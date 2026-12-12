// @io-wall-ok filesystem process
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isBlockingCiTask, PR_TASKS } from './ci-stage';
import { isNumber, isRecord, isString } from './json-narrow';
import { PR_TASK_SECONDS } from './pr-selection';
import { toolchainsFor } from './task-toolchains';
import { MAIN_VERIFY_TASKS } from './turbo-ci-catalog';
import { browserTask, solverTask } from './verify-browser-tasks';
import { NIGHTLY_SUITES } from './verify-profile';
import { readTaskCosts } from './verify-task-costs';

export const VERIFY_CI_COMMAND = 'turbo-ci-run.ts verify:ci';
export const PR_DEADLINE_SECONDS = 120;
export const RELEASE_CEILING_SECONDS = 600;
export const NIGHTLY_CEILING_SECONDS = 3600;
export const GOVERNANCE_FILE_CAP = 40;
export const ALLOWED_PULL_REQUEST_SECRET = 'TURBO_TOKEN';
export const MERGE_QUEUE_DEFERRAL = 'Verify Merge Queue';
export const NIGHTLY_DEFERRAL = 'nightly stage';

export const RELEASE_INTEGRITY_TASKS: readonly string[] = [
  '@libs/tools-harness-ts#verify:secrets',
  '@libs/runtime-server-ts#verify:schema-evolution',
];

const RELEASE_INTEGRITY = new Set(RELEASE_INTEGRITY_TASKS);
const PULL_REQUEST_SECRET_EXCEPTIONS = new Set([
  '.github/workflows/mobile.yml',
]);

const REQUIRED_PATHS: readonly string[] = [
  '.github/workflows/verify-pr.yml',
  '.github/workflows/factory-scope.yml',
  '.github/workflows/deploy.yml',
  'libs/tools-harness-ts/ci-budgets.json',
  'libs/tools-harness-ts/scripts/ci-stage.ts',
  'libs/tools-harness-ts/scripts/pr-selection.ts',
  'libs/infra-shared-ts/tofu/modules/repository/required-checks/factory-scope.json',
  'libs/infra-shared-ts/tofu/modules/repository/required-checks/verify-end.json',
];

const STAGE_LIMITS: Readonly<Record<string, number>> = {
  pr: PR_DEADLINE_SECONDS,
  release: RELEASE_CEILING_SECONDS,
  nightly: NIGHTLY_CEILING_SECONDS,
};

export type VerificationStage = 'pr' | 'release' | 'nightly';

export type GovernanceText = Readonly<Record<string, string | null>>;

export const FACTORY_SCOPE_LITERALS: readonly string[] = [
  VERIFY_CI_COMMAND,
  'VERIFY_DEADLINE_SECONDS',
  'release-integrity',
  'allow-governance-change',
  'pulls.listFiles',
  'repos.getContent',
  NIGHTLY_DEFERRAL,
];

export function isWatchedGovernanceFile(path: string): boolean {
  if (REQUIRED_PATHS.includes(path)) return true;
  if (
    path.startsWith('.github/workflows/') &&
    (path.endsWith('.yml') || path.endsWith('.yaml'))
  )
    return true;
  return path.includes('/required-checks/') && path.endsWith('.json');
}

const BLOCK_SCALARS: ReadonlySet<string> = new Set(['|', '|-', '>', '>-']);

function lineIndent(line: string): number {
  const match = /^\s*/.exec(line);
  return match === null ? 0 : match[0].length;
}

function unquoteRun(inline: string): string {
  const quote = inline[0];
  if (quote !== "'" && quote !== '"') return inline;
  if (!inline.endsWith(quote) || inline.length < 2) return inline;
  return inline.slice(1, -1);
}

function readRunLine(
  line: string
): { readonly indent: number; readonly inline: string } | null {
  const match = /^(\s*)run:\s*(.*)$/.exec(line);
  if (match === null) return null;
  const indent = match[1]?.length ?? 0;
  const raw = match[2] ?? '';
  return { indent, inline: raw.replace(/^&\S+\s+/, '').trim() };
}

function blockBody(
  lines: readonly string[],
  start: number,
  indent: number
): string {
  const chunk: string[] = [];
  for (let inner = start; inner < lines.length; inner += 1) {
    const next = lines[inner] ?? '';
    if (next.trim() === '') {
      chunk.push(next);
      continue;
    }
    if (lineIndent(next) <= indent) break;
    chunk.push(next);
  }
  return chunk.join('\n');
}

export function runBodies(text: string): readonly string[] {
  const bodies: string[] = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = readRunLine(lines[index] ?? '');
    if (parsed === null) continue;
    if (BLOCK_SCALARS.has(parsed.inline)) {
      bodies.push(blockBody(lines, index + 1, parsed.indent));
      continue;
    }
    const inline = unquoteRun(parsed.inline);
    if (inline !== '') bodies.push(inline);
  }
  return bodies;
}

export function verificationStage(
  taskId: string,
  input: {
    readonly prTasks: readonly string[];
    readonly costs: Readonly<Record<string, number>>;
  }
): VerificationStage {
  if (RELEASE_INTEGRITY.has(taskId)) return 'release';
  if (!isBlockingCiTask(taskId, input.prTasks)) return 'nightly';
  if (
    browserTask(taskId) ||
    solverTask(taskId) ||
    toolchainsFor([taskId]).length > 0
  )
    return 'nightly';
  const seconds = input.costs[taskId] ?? 0;
  return seconds > PR_TASK_SECONDS ? 'nightly' : 'pr';
}

export function catalogStageViolations(input: {
  readonly tasks: readonly string[];
  readonly prTasks: readonly string[];
  readonly costs: Readonly<Record<string, number>>;
}): readonly string[] {
  const problems: string[] = [];
  for (const taskId of input.tasks) {
    const stage = verificationStage(taskId, input);
    if (stage !== 'pr' && stage !== 'release' && stage !== 'nightly')
      problems.push(`${taskId} has no verification stage`);
  }
  return problems;
}

export function governanceInvariantViolations(
  files: GovernanceText
): readonly string[] {
  const problems: string[] = [];
  for (const [path, text] of Object.entries(files)) {
    if (text === null) {
      problems.push(`${path} was deleted or could not be read`);
      continue;
    }
    problems.push(...fileViolations(path, text));
  }
  return problems;
}

export function repositoryReadinessViolations(root: string): readonly string[] {
  const files: Record<string, string | null> = {};
  for (const path of REQUIRED_PATHS) files[path] = readOptional(root, path);
  const workflowDir = join(root, '.github/workflows');
  if (existsSync(workflowDir)) {
    for (const name of readdirSync(workflowDir)) {
      if (!name.endsWith('.yml') && !name.endsWith('.yaml')) continue;
      const path = `.github/workflows/${name}`;
      files[path] = readFileSync(join(workflowDir, name), 'utf8');
    }
  }
  const checksDir = join(
    root,
    'libs/infra-shared-ts/tofu/modules/repository/required-checks'
  );
  if (existsSync(checksDir)) {
    for (const name of readdirSync(checksDir)) {
      if (!name.endsWith('.json')) continue;
      const path = `libs/infra-shared-ts/tofu/modules/repository/required-checks/${name}`;
      files[path] = readFileSync(join(checksDir, name), 'utf8');
    }
  }
  const nightly = Object.values(NIGHTLY_SUITES).flatMap((suite) => [
    ...suite.tasks,
  ]);
  return [
    ...governanceInvariantViolations(files),
    ...catalogStageViolations({
      tasks: [...MAIN_VERIFY_TASKS, ...nightly],
      prTasks: PR_TASKS,
      costs: readTaskCosts(),
    }),
  ];
}

function readOptional(root: string, path: string): string | null {
  const absolute = join(root, path);
  return existsSync(absolute) ? readFileSync(absolute, 'utf8') : null;
}

function fileViolations(path: string, text: string): readonly string[] {
  if (path === '.github/workflows/verify-pr.yml')
    return verifyWorkflowViolations(text);
  if (path === '.github/workflows/factory-scope.yml')
    return factoryScopeViolations(text);
  if (path === '.github/workflows/deploy.yml') return deployViolations(text);
  if (path === 'libs/tools-harness-ts/ci-budgets.json')
    return budgetViolations(text, path);
  if (path === 'libs/tools-harness-ts/scripts/ci-stage.ts')
    return prTaskViolations(text);
  if (path === 'libs/tools-harness-ts/scripts/pr-selection.ts')
    return selectionViolations(text);
  return otherFileViolations(path, text);
}

function otherFileViolations(path: string, text: string): readonly string[] {
  if (path.includes('/required-checks/') && path.endsWith('.json'))
    return requiredCheckViolations(path, text);
  if (pullRequestWorkflow(path, text)) return secretViolations(path, text);
  return [];
}

function pullRequestWorkflow(path: string, text: string): boolean {
  return (
    path.startsWith('.github/workflows/') &&
    /\bpull_request:\s/.test(text) &&
    !PULL_REQUEST_SECRET_EXCEPTIONS.has(path)
  );
}

function verifyWorkflowViolations(text: string): readonly string[] {
  const problems: string[] = [
    ...secretViolations('.github/workflows/verify-pr.yml', text),
  ];
  if (!runBodies(text).some((body) => body.includes(VERIFY_CI_COMMAND)))
    problems.push(`verify:end must run ${VERIFY_CI_COMMAND}`);
  const deadlines = [
    ...text.matchAll(/VERIFY_DEADLINE_SECONDS:\s*['"]?(\d+)/g),
  ];
  if (deadlines.length === 0)
    problems.push('verify-pr.yml must set VERIFY_DEADLINE_SECONDS');
  for (const deadline of deadlines) {
    const seconds = Number(deadline[1]);
    if (seconds > PR_DEADLINE_SECONDS)
      problems.push(
        `VERIFY_DEADLINE_SECONDS ${String(seconds)} exceeds ${String(PR_DEADLINE_SECONDS)}`
      );
  }
  return problems;
}

function secretViolations(path: string, text: string): readonly string[] {
  const problems: string[] = [];
  for (const match of text.matchAll(/\bsecrets\.([A-Z0-9_]+)/g)) {
    const name = match[1] ?? '';
    if (name !== ALLOWED_PULL_REQUEST_SECRET)
      problems.push(`${path} references secrets.${name}`);
  }
  return problems;
}

function factoryScopeViolations(text: string): readonly string[] {
  const problems: string[] = [];
  if (!text.includes('pull_request_target'))
    problems.push('factory-scope must keep pull_request_target');
  const botAuthor = 'isBot' + 'Author';
  const botType = "=== '" + 'Bot' + "'";
  const botSuffix = '[' + 'bot' + ']';
  if (
    text.includes(botAuthor) ||
    text.includes(botType) ||
    text.includes(botSuffix)
  )
    problems.push('factory-scope must judge every author');
  if (!text.includes('pulls.listFiles'))
    problems.push('factory-scope must list changed files');
  if (!text.includes('repos.getContent'))
    problems.push('factory-scope must read proposed governance files');
  if (!text.includes('allow-governance-change'))
    problems.push(
      'factory-scope must record that allow-governance-change does not skip checks'
    );
  if (text.includes('actions/checkout'))
    problems.push('factory-scope must not check out pull request code');
  return problems;
}

function deployViolations(text: string): readonly string[] {
  const problems: string[] = [];
  if (!text.includes('\n  release-integrity:'))
    problems.push('deploy.yml is missing release-integrity');
  if (!/ {2}release-data:[\s\S]*?\n {4}needs: \[release-integrity\]/.test(text))
    problems.push('release-data must need release-integrity');
  if (
    !/ {2}release-promote:[\s\S]*?\n {4}needs: \[release-integrity,/.test(text)
  )
    problems.push('release-promote must need release-integrity');
  if (
    !/ {2}release-promote-migration:[\s\S]*?\n {4}needs: \[release-integrity,/.test(
      text
    )
  )
    problems.push('release-promote-migration must need release-integrity');
  const recover =
    text.split('\n  release-recover:')[1]?.split('\n  deploy-rollback:')[0] ??
    '';
  const rollback = text.split('\n  deploy-rollback:')[1] ?? '';
  if (recover.includes('factory-paused'))
    problems.push(
      'release-recover must stay available while the factory is paused'
    );
  if (rollback.includes('factory-paused'))
    problems.push(
      'deploy-rollback must stay available while the factory is paused'
    );
  return problems;
}

function budgetViolations(text: string, path: string): readonly string[] {
  const parsed = parsedBudget(text);
  if (typeof parsed === 'string') return [`${path} ${parsed}`];
  return budgetLimitViolations(path, parsed);
}

function parsedBudget(text: string): Record<string, unknown> | string {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) return 'is not an object';
    return parsed;
  } catch {
    return 'is not valid JSON';
  }
}

function budgetLimitViolations(
  path: string,
  parsed: Record<string, unknown>
): readonly string[] {
  const problems: string[] = [];
  const mandated = parsed['mandatedMaxSeconds'];
  const stages = parsed['stages'];
  if (!isRecord(mandated))
    problems.push(`${path} is missing mandatedMaxSeconds`);
  if (!isRecord(stages)) problems.push(`${path} is missing stages`);
  for (const [stage, limit] of Object.entries(STAGE_LIMITS)) {
    problems.push(
      ...stageBudgetViolations(path, stage, limit, { mandated, stages })
    );
  }
  problems.push(...requiredCheckNameViolations(path, parsed['requiredChecks']));
  return problems;
}

function stageBudgetViolations(
  path: string,
  stage: string,
  limit: number,
  sections: { readonly mandated: unknown; readonly stages: unknown }
): readonly string[] {
  const problems: string[] = [];
  if (
    isRecord(sections.mandated) &&
    !withinNumber(sections.mandated[stage], limit)
  )
    problems.push(
      `${path} mandatedMaxSeconds.${stage} exceeds ${String(limit)}`
    );
  problems.push(...ceilingViolation(path, stage, limit, sections.stages));
  return problems;
}

function withinNumber(value: unknown, limit: number): boolean {
  return isNumber(value) && value <= limit;
}

function ceilingViolation(
  path: string,
  stage: string,
  limit: number,
  stages: unknown
): readonly string[] {
  if (!isRecord(stages)) return [];
  const block = stages[stage];
  if (!isRecord(block) || !withinNumber(block['ceilingSeconds'], limit))
    return [`${path} stages.${stage}.ceilingSeconds exceeds ${String(limit)}`];
  return [];
}

function requiredCheckNameViolations(
  path: string,
  checks: unknown
): readonly string[] {
  if (
    isRecord(checks) &&
    isString(checks['verify:end']) &&
    isString(checks['factory-scope'])
  )
    return [];
  return [`${path} required checks must keep verify:end and factory-scope`];
}

function prTaskViolations(text: string): readonly string[] {
  const match = /export const PR_TASKS\b[\s\S]*?=\s*\[([\s\S]*?)\];/.exec(text);
  if (match === null) return ['ci-stage.ts is missing PR_TASKS'];
  const body = match[1] ?? '';
  const problems: string[] = [];
  for (const token of ["'tc'", "'lint'", "'test'", 'verify:secrets']) {
    if (!body.includes(token)) problems.push(`PR_TASKS must include ${token}`);
  }
  return problems;
}

function selectionViolations(text: string): readonly string[] {
  const problems: string[] = [];
  if (text.includes(MERGE_QUEUE_DEFERRAL))
    problems.push(
      `pr selection must not defer tasks to ${MERGE_QUEUE_DEFERRAL}`
    );
  if (!text.includes(NIGHTLY_DEFERRAL))
    problems.push(`pr selection must name the ${NIGHTLY_DEFERRAL}`);
  return problems;
}

function requiredCheckViolations(
  path: string,
  text: string
): readonly string[] {
  if (path.endsWith('/factory-scope.json'))
    return text.includes('"context": "factory-scope"')
      ? []
      : ['factory-scope required check was renamed'];
  if (path.endsWith('/verify-end.json'))
    return text.includes('"context": "verify:end"')
      ? []
      : ['verify:end required check was renamed'];
  return [`${path} would add a required check`];
}

if (import.meta.main) {
  const violations = repositoryReadinessViolations(
    join(import.meta.dirname, '../../..')
  );
  if (violations.length > 0) {
    for (const violation of violations) console.error(violation);
    process.exitCode = 1;
  } else process.stdout.write('factory-readiness: integrity holds\n');
}
