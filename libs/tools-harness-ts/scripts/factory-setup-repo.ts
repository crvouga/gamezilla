// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  detectBillingMode,
  FACTORY_SETUP_CONFIG,
  type RepoReadiness,
  setWorkflowBillingMode,
} from './factory-setup-plan';
import { jsonField, jsonString } from './json-fields';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const SOLVER_WORKFLOWS = [
  '.github/workflows/issue-solver-codex.md',
  '.github/workflows/issue-solver-claude.md',
  '.github/workflows/issue-solver-gemini.md',
  '.github/workflows/issue-solver-grok.md',
] as const;

type GhAwCmd = { readonly cmd: string; readonly prefix: readonly string[] };

export function writeOut(text: string): void {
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

export function ensureGhAuthenticated(checkOnly: boolean): void {
  if (runCapture('gh', ['auth', 'status']).ok) return;
  if (checkOnly) {
    throw new Error('GitHub CLI is not authenticated; run `gh auth login`.');
  }
  writeOut('GitHub CLI is not authenticated. Starting `gh auth login`...');
  if (!runInteractive('gh', ['auth', 'login'])) {
    throw new Error('`gh auth login` failed.');
  }
}

export function ensureGhAwInstalled(checkOnly: boolean): GhAwCmd {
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

export function readRepoReadiness(override?: string): RepoReadiness {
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

export function applyRepoSettings(state: RepoReadiness): void {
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

export function updateWorkflowBilling(mode: 'seat' | 'org'): void {
  for (const relPath of SOLVER_WORKFLOWS) {
    const fullPath = join(REPO_ROOT, relPath);
    const updated = setWorkflowBillingMode(
      readFileSync(fullPath, 'utf8'),
      mode
    );
    writeFileSync(fullPath, updated, 'utf8');
  }
}

export function saveRepoSecret(
  repo: string,
  secretName: string,
  token: string
): void {
  const result = spawnSync(
    'gh',
    ['secret', 'set', secretName, '--repo', repo],
    {
      cwd: REPO_ROOT,
      input: token,
      encoding: 'utf8',
    }
  );
  if (result.status !== 0) {
    const detail = (result.stderr ?? '').trim();
    throw new Error(
      `Failed to set secret ${secretName}${detail.length > 0 ? `: ${detail}` : ''}`
    );
  }
}

export function locksConsistent(): boolean {
  return runCapture('bun', [
    'libs/tools-harness-ts/scripts/verify-gh-aw-locks.ts',
    '--require-gh-aw',
  ]).ok;
}

export function runFinalValidation(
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
