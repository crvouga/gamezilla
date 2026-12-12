import {
  ALLOWED_PULL_REQUEST_SECRET,
  MERGE_QUEUE_DEFERRAL,
  NIGHTLY_CEILING_SECONDS,
  NIGHTLY_DEFERRAL,
  PR_DEADLINE_SECONDS,
  RELEASE_CEILING_SECONDS,
  VERIFY_CI_COMMAND,
} from './factory-limits';
import { isNumber, isRecord, isString } from './json-narrow';
import { runBodies } from './workflow-run-bodies';

const PULL_REQUEST_SECRET_EXCEPTIONS = new Set([
  '.github/workflows/mobile.yml',
]);

export const REQUIRED_GOVERNANCE_PATHS: readonly string[] = [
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

export type GovernanceText = Readonly<Record<string, string | null>>;

export function isWatchedGovernanceFile(path: string): boolean {
  if (REQUIRED_GOVERNANCE_PATHS.includes(path)) return true;
  if (
    path.startsWith('.github/workflows/') &&
    (path.endsWith('.yml') || path.endsWith('.yaml'))
  )
    return true;
  return path.includes('/required-checks/') && path.endsWith('.json');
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
