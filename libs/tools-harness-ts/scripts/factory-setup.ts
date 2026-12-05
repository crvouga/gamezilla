#!/usr/bin/env bun
// @io-wall-ok filesystem process platform
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  detectBillingMode,
  evaluateProviderStatuses,
  evaluateReadiness,
  FACTORY_SETUP_CONFIG,
  formatProviderStatusReport,
  formatReadinessReport,
  parseSetupArgs,
  type RepoReadiness,
  setWorkflowBillingMode,
} from './factory-setup-plan';
import { jsonField, jsonString } from './json-fields';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const SOLVER_WORKFLOWS = [
  '.github/workflows/issue-solver-codex.md',
  '.github/workflows/issue-solver-claude.md',
] as const;

type GhAwCmd = { readonly cmd: string; readonly prefix: readonly string[] };

function writeOut(text: string): void {
  process.stdout.write(`${text}\n`);
}

function runCapture(
  cmd: string,
  args: readonly string[]
): { readonly ok: boolean; readonly stdout: string; readonly stderr: string } {
  const result = spawnSync(cmd, [...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function runInteractive(cmd: string, args: readonly string[]): boolean {
  const result = spawnSync(cmd, [...args], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  return result.status === 0;
}

function resolveGhAw(): GhAwCmd | undefined {
  const extBin = join(homedir(), '.local/share/gh/extensions/gh-aw/gh-aw');
  if (existsSync(extBin)) return { cmd: extBin, prefix: [] };
  if (runCapture('gh', ['aw', 'version']).ok)
    return { cmd: 'gh', prefix: ['aw'] };
  return undefined;
}

function ensureGhAuthenticated(checkOnly: boolean): void {
  if (runCapture('gh', ['auth', 'status']).ok) return;
  if (checkOnly) {
    throw new Error('GitHub CLI is not authenticated; run `gh auth login`.');
  }
  writeOut('GitHub CLI is not authenticated. Starting `gh auth login`...');
  if (!runInteractive('gh', ['auth', 'login'])) {
    throw new Error('`gh auth login` failed.');
  }
}

function ensureGhAwInstalled(checkOnly: boolean): GhAwCmd {
  const existing = resolveGhAw();
  if (existing !== undefined) return existing;
  if (checkOnly) {
    throw new Error(
      'gh-aw CLI extension is not installed; run `gh extension install github/gh-aw`.'
    );
  }
  writeOut(
    'Installing official GitHub Agentic Workflows extension (`github/gh-aw`)...'
  );
  if (!runInteractive('gh', ['extension', 'install', 'github/gh-aw'])) {
    throw new Error('Failed to install `github/gh-aw` extension.');
  }
  const installed = resolveGhAw();
  if (installed === undefined) {
    throw new Error('`gh aw` still unavailable after installation.');
  }
  return installed;
}

function detectRepo(override?: string): {
  readonly repo: string;
  readonly ownerType: string;
  readonly allowAutoMerge: boolean;
} {
  let repo = override;
  if (repo === undefined) {
    const view = runCapture('gh', ['repo', 'view', '--json', 'nameWithOwner']);
    if (!view.ok) {
      throw new Error(
        `Could not resolve GitHub repository: ${view.stderr.trim()}`
      );
    }
    repo = jsonString(jsonField(JSON.parse(view.stdout), 'nameWithOwner'));
  }
  if (repo === undefined) {
    throw new Error('GitHub CLI did not return repository nameWithOwner.');
  }
  const meta = runCapture('gh', ['api', `repos/${repo}`]);
  if (!meta.ok) {
    throw new Error(
      `Could not read repository metadata for ${repo}: ${meta.stderr.trim()}`
    );
  }
  const parsed: unknown = JSON.parse(meta.stdout);
  const ownerType =
    jsonString(jsonField(jsonField(parsed, 'owner'), 'type')) ?? 'User';
  const allowAutoMerge = jsonField(parsed, 'allow_auto_merge') === true;
  return { repo, ownerType, allowAutoMerge };
}

function listSecretNames(repo: string): ReadonlySet<string> {
  const secretsRes = runCapture('gh', [
    'secret',
    'list',
    '--repo',
    repo,
    '--json',
    'name',
  ]);
  if (!secretsRes.ok) return new Set();
  const rows: unknown = JSON.parse(secretsRes.stdout);
  if (!Array.isArray(rows)) return new Set();
  const names = new Set<string>();
  for (const row of rows) {
    const name = jsonString(jsonField(row, 'name'));
    if (name !== undefined) names.add(name);
  }
  return names;
}

function readRepoReadiness(override?: string): RepoReadiness {
  const info = detectRepo(override);
  const workflowPerm = runCapture('gh', [
    'api',
    `repos/${info.repo}/actions/permissions/workflow`,
  ]);
  const permJson: unknown = workflowPerm.ok
    ? JSON.parse(workflowPerm.stdout)
    : {};
  const actionsCanApprovePrs =
    jsonField(permJson, 'can_approve_pull_request_reviews') === true;
  const labelRes = runCapture('gh', [
    'api',
    `repos/${info.repo}/labels/${FACTORY_SETUP_CONFIG.agentLabelName}`,
  ]);
  const codexMd = readFileSync(join(REPO_ROOT, SOLVER_WORKFLOWS[0]), 'utf8');
  return {
    repo: info.repo,
    ownerType: info.ownerType,
    actionsCanApprovePrs,
    allowAutoMerge: info.allowAutoMerge,
    hasAgentGeneratedLabel: labelRes.ok,
    configuredSecrets: listSecretNames(info.repo),
    billingMode: detectBillingMode(codexMd),
  };
}

function applyRepoSettings(state: RepoReadiness): void {
  if (!state.actionsCanApprovePrs) {
    writeOut('Enabling GitHub Actions PR creation and approval...');
    const res = runCapture('gh', [
      'api',
      '--method',
      'PUT',
      `repos/${state.repo}/actions/permissions/workflow`,
      '-f',
      'default_workflow_permissions=read',
      '-F',
      'can_approve_pull_request_reviews=true',
    ]);
    if (!res.ok) {
      writeOut(
        `Could not update Actions PR permissions automatically: ${res.stderr.trim()}`
      );
      writeOut(
        `Enable "Allow GitHub Actions to create and approve pull requests" at: https://github.com/${state.repo}/settings/actions`
      );
    }
  }
  if (!state.allowAutoMerge) {
    writeOut('Enabling repository auto-merge...');
    const res = runCapture('gh', [
      'api',
      '--method',
      'PATCH',
      `repos/${state.repo}`,
      '-F',
      'allow_auto_merge=true',
    ]);
    if (!res.ok) {
      writeOut(`Warning: could not enable auto-merge: ${res.stderr.trim()}`);
    }
  }
  if (!state.hasAgentGeneratedLabel) {
    writeOut(`Creating "${FACTORY_SETUP_CONFIG.agentLabelName}" label...`);
    runCapture('gh', [
      'label',
      'create',
      FACTORY_SETUP_CONFIG.agentLabelName,
      '--repo',
      state.repo,
      '--color',
      '5319e7',
      '--description',
      'Pull request created autonomously by gh-aw issue factory',
      '--force',
    ]);
  }
}

function openBrowserUrl(url: string): void {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawnSync(opener, [url], { stdio: 'ignore' });
}

async function confirmPrompt(
  prompt: string,
  defaultYes: boolean
): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? '[Y/n]' : '[y/N]';
    const answer = (await rl.question(`${prompt} ${suffix} `))
      .trim()
      .toLowerCase();
    if (answer === '') return defaultYes;
    return answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }
}

function updateWorkflowBilling(mode: 'seat' | 'org'): void {
  for (const relPath of SOLVER_WORKFLOWS) {
    const fullPath = join(REPO_ROOT, relPath);
    const updated = setWorkflowBillingMode(
      readFileSync(fullPath, 'utf8'),
      mode
    );
    writeFileSync(fullPath, updated, 'utf8');
  }
}

async function configureSecretInteractive(options: {
  readonly repo: string;
  readonly secretName: string;
  readonly alreadySet: boolean;
  readonly description: string;
}): Promise<void> {
  const { repo, secretName, alreadySet, description } = options;
  const prompt = alreadySet
    ? `${secretName} is already set. Rotate it now?`
    : `Configure ${secretName} now? (${description})`;
  if (!(await confirmPrompt(prompt, !alreadySet))) return;
  writeOut(
    `Create a fine-grained PAT at: ${FACTORY_SETUP_CONFIG.patCreateUrl}`
  );
  writeOut(`Required permissions: ${description}`);
  if (
    await confirmPrompt('Open GitHub token creation page in browser?', false)
  ) {
    openBrowserUrl(FACTORY_SETUP_CONFIG.patCreateUrl);
  }
  const ok = runInteractive('gh', [
    'secret',
    'set',
    secretName,
    '--repo',
    repo,
  ]);
  if (!ok) {
    throw new Error(`Failed to set secret ${secretName}`);
  }
}

async function configureBillingAndSecrets(
  state: RepoReadiness
): Promise<boolean> {
  let billingMode = state.billingMode;
  let billingChanged = false;
  if (state.ownerType === 'Organization') {
    const useOrg = await confirmPrompt(
      'Organization repository detected. Use org Copilot CLI billing (`copilot-requests: write`) instead of `COPILOT_GITHUB_TOKEN`?',
      billingMode === 'org'
    );
    billingMode = useOrg ? 'org' : 'seat';
    if (billingMode !== state.billingMode) {
      updateWorkflowBilling(billingMode);
      billingChanged = true;
      writeOut(`Updated workflow billing mode to: ${billingMode}`);
    }
  }
  if (billingMode === 'seat') {
    await configureSecretInteractive({
      repo: state.repo,
      secretName: FACTORY_SETUP_CONFIG.requiredSeatSecret,
      alreadySet: state.configuredSecrets.has(
        FACTORY_SETUP_CONFIG.requiredSeatSecret
      ),
      description: 'Account permission -> Copilot Requests: Read-only',
    });
  }
  await configureSecretInteractive({
    repo: state.repo,
    secretName: FACTORY_SETUP_CONFIG.recommendedCiSecret,
    alreadySet: state.configuredSecrets.has(
      FACTORY_SETUP_CONFIG.recommendedCiSecret
    ),
    description:
      'Repository permissions -> Contents: Read and write, Pull requests: Read and write (so factory PRs trigger Verify PR & auto-merge)',
  });
  return billingChanged;
}

function locksConsistent(): boolean {
  return runCapture('bun', [
    'libs/tools-harness-ts/scripts/verify-gh-aw-locks.ts',
    '--require-gh-aw',
  ]).ok;
}

function runFinalValidation(
  ghAw: GhAwCmd,
  repo: string,
  mustCompile: boolean
): void {
  if (mustCompile || !locksConsistent()) {
    writeOut('\nCompiling and validating gh-aw workflows...');
    if (
      !runInteractive(ghAw.cmd, [
        ...ghAw.prefix,
        'compile',
        '--validate',
        '--no-check-update',
        '--no-logo',
      ])
    ) {
      throw new Error('gh aw compile --validate failed.');
    }
  }
  if (
    !runInteractive('bun', [
      'libs/tools-harness-ts/scripts/verify-gh-aw-locks.ts',
      '--require-gh-aw',
    ])
  ) {
    throw new Error('verify-gh-aw-locks failed.');
  }
  writeOut('\nRunning `gh aw doctor`...');
  runInteractive(ghAw.cmd, [
    ...ghAw.prefix,
    'doctor',
    '--repo',
    repo,
    '--dir',
    '.',
  ]);
}

async function main(): Promise<number> {
  const options = parseSetupArgs(process.argv.slice(2));
  ensureGhAuthenticated(options.checkOnly);
  const ghAw = ensureGhAwInstalled(options.checkOnly);
  const before = readRepoReadiness(options.repoOverride);
  const beforeItems = evaluateReadiness(before);
  writeOut(formatReadinessReport(before.repo, beforeItems));
  writeOut(formatProviderStatusReport(evaluateProviderStatuses(before)));
  if (options.checkOnly) {
    const locksOk = locksConsistent();
    writeOut(`  [${locksOk ? 'ok' : 'missing'}] gh-aw lockfiles match sources`);
    const requiredOk =
      locksOk &&
      beforeItems
        .filter((item) => item.id !== 'ci-trigger')
        .every((item) => item.ok);
    return requiredOk ? 0 : 1;
  }
  applyRepoSettings(before);
  const billingChanged = await configureBillingAndSecrets(before);
  runFinalValidation(ghAw, before.repo, billingChanged);
  const after = readRepoReadiness(before.repo);
  writeOut('');
  writeOut(formatReadinessReport(after.repo, evaluateReadiness(after)));
  writeOut(formatProviderStatusReport(evaluateProviderStatuses(after)));
  return 0;
}

if (import.meta.main) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`factory:setup error: ${message}`);
      process.exit(1);
    }
  );
}
