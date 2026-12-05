#!/usr/bin/env bun
// @io-wall-ok filesystem process network clock
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  buildPatGuide,
  detectBillingMode,
  evaluateCiTriggerResponses,
  evaluateCopilotModelsResponse,
  evaluateProviderStatuses,
  evaluateReadiness,
  FACTORY_SETUP_CONFIG,
  formatPatGuide,
  formatProviderStatusReport,
  formatReadinessReport,
  formatRepoLinks,
  type PatGuide,
  type PatKind,
  parseSetupArgs,
  type RepoReadiness,
  setWorkflowBillingMode,
  type TokenValidationResult,
  validateTokenFormat,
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

function readHiddenInput(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    return rl.question(prompt).finally(() => rl.close());
  }
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    const cleanup = (): void => {
      stdin.off('data', onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
    };
    const onData = (chunk: Buffer): void => {
      const text = chunk.toString('utf8');
      for (const ch of text) {
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Setup cancelled by user.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else if (ch >= '!' && ch <= '~') {
          value += ch;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function validateCopilotTokenLive(
  token: string
): Promise<TokenValidationResult> {
  try {
    const response = await fetch(FACTORY_SETUP_CONFIG.copilotModelsUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Copilot-Integration-Id': 'agentic-workflows',
        'X-GitHub-Api-Version': '2026-07-01',
        'User-Agent': 'factory-setup',
      },
    });
    const bodyText = await response.text();
    return evaluateCopilotModelsResponse(response.status, bodyText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Could not reach api.githubcopilot.com to validate token: ${message}`,
    };
  }
}

async function validateCiTriggerTokenLive(
  repo: string,
  token: string
): Promise<TokenValidationResult> {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'factory-setup',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  try {
    const [repoRes, pullsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${repo}`, { headers }),
      fetch(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=1`, {
        headers,
      }),
    ]);
    let repoPayload: unknown = null;
    try {
      repoPayload = await repoRes.json();
    } catch {
      repoPayload = null;
    }
    return evaluateCiTriggerResponses({
      repo,
      repoStatus: repoRes.status,
      repoPayload,
      pullsStatus: pullsRes.status,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Could not reach api.github.com to validate token: ${message}`,
    };
  }
}

async function validateToken(
  repo: string,
  kind: PatKind,
  rawToken: string
): Promise<TokenValidationResult> {
  const formatCheck = validateTokenFormat(kind, rawToken);
  if (!formatCheck.ok) return formatCheck;
  const token = rawToken.trim();
  if (kind === 'copilot') {
    return validateCopilotTokenLive(token);
  }
  return validateCiTriggerTokenLive(repo, token);
}

function saveRepoSecret(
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

function buildRotationSuffix(): string {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

async function configureSecretInteractive(options: {
  readonly repo: string;
  readonly guide: PatGuide;
  readonly alreadySet: boolean;
}): Promise<void> {
  const { repo, guide, alreadySet } = options;
  const prompt = alreadySet
    ? `${guide.secretName} is already set. Rotate and validate a new token now?`
    : `Configure ${guide.secretName} now? (${guide.permissions.join(', ')})`;
  if (!(await confirmPrompt(prompt, !alreadySet))) return;
  writeOut('');
  if (alreadySet) {
    writeOut(
      `Rotating ${guide.secretName}: delete the old token first so stale tokens do not accumulate:`
    );
    writeOut(`  ${guide.manageUrl}`);
    writeOut('');
  }
  writeOut(formatPatGuide(guide));
  for (;;) {
    const rawToken = await readHiddenInput(
      `Paste ${guide.secretName} (hidden, press Enter when done): `
    );
    writeOut(`Validating ${guide.secretName}...`);
    const validation = await validateToken(repo, guide.kind, rawToken);
    if (validation.ok) {
      writeOut(`[ok] ${validation.summary}`);
      saveRepoSecret(repo, guide.secretName, rawToken.trim());
      writeOut(`[ok] Saved ${guide.secretName} to ${repo}.`);
      return;
    }
    writeOut('');
    writeOut(`[INVALID TOKEN] ${guide.secretName}: ${validation.error}`);
    writeOut(`  Pre-filled URL: ${guide.url}`);
    writeOut('  The invalid token was NOT saved.');
    if (!(await confirmPrompt('Try pasting another token?', true))) {
      throw new Error(
        `Aborted: ${guide.secretName} failed validation and was not saved.`
      );
    }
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
    const copilotAlreadySet = state.configuredSecrets.has(
      FACTORY_SETUP_CONFIG.requiredSeatSecret
    );
    await configureSecretInteractive({
      repo: state.repo,
      guide: buildPatGuide(
        state.repo,
        'copilot',
        copilotAlreadySet ? buildRotationSuffix() : undefined
      ),
      alreadySet: copilotAlreadySet,
    });
  }
  const ciAlreadySet = state.configuredSecrets.has(
    FACTORY_SETUP_CONFIG.recommendedCiSecret
  );
  await configureSecretInteractive({
    repo: state.repo,
    guide: buildPatGuide(
      state.repo,
      'ci-trigger',
      ciAlreadySet ? buildRotationSuffix() : undefined
    ),
    alreadySet: ciAlreadySet,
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
    writeOut('');
    writeOut(formatRepoLinks(before.repo));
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
  writeOut(formatRepoLinks(after.repo));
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
