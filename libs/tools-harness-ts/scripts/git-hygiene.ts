#!/usr/bin/env bun
// @io-wall-ok clock process environment
import {
  githubRepository,
  type HygieneDecision,
  type HygienePull,
  hygieneDecision,
  IDLE_DAYS,
} from './git-hygiene-policy';

type LocalBranch = {
  name: string;
  sha: string;
  worktree: string | null;
};

type InventoryEntry = LocalBranch & HygieneDecision;

type AuditContext = {
  readonly repo: string;
  readonly gh: string;
  readonly remotes: ReadonlyMap<string, string>;
};

function command(program: string, args: string[]): string {
  const result = Bun.spawnSync([program, ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, NO_COLOR: '1', GH_NO_COLOR: '1' },
  });
  const stdout = result.stdout.toString().replace(/\u001b\[[0-9;]*m/gu, '');
  if (result.exitCode !== 0)
    throw new Error(
      `${program} ${args.join(' ')}: ${result.stderr.toString().trim()}`
    );
  const jsonAt = stdout.search(/[[{]/u);
  return (jsonAt > 0 ? stdout.slice(jsonAt) : stdout).trim();
}

const git = (...args: string[]) => command('git', args);

function authenticatedGithubCli(): string {
  for (const candidate of ['gh', 'gh.exe']) {
    if (Bun.which(candidate) === null) continue;
    const status = Bun.spawnSync([candidate, 'auth', 'status'], {
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 20_000,
    });
    if (status.exitCode === 0) return candidate;
  }
  throw new Error(
    'Sign in to GitHub CLI on this machine; existing Windows logins are supported.'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isHygienePull(value: unknown): value is HygienePull {
  return (
    isRecord(value) &&
    typeof value['state'] === 'string' &&
    typeof value['headRefOid'] === 'string' &&
    typeof value['baseRefName'] === 'string' &&
    (value['mergeCommit'] === null ||
      (isRecord(value['mergeCommit']) &&
        typeof value['mergeCommit']['oid'] === 'string'))
  );
}

function isOpenPull(value: unknown): value is { headRefName: string } {
  return isRecord(value) && typeof value['headRefName'] === 'string';
}

function parseJsonArray<T>(
  text: string,
  isItem: (value: unknown) => value is T,
  what: string
): T[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || !parsed.every(isItem))
    throw new Error(`GitHub returned an unexpected ${what} shape`);
  return parsed;
}

function included(sha: string): boolean {
  const result = Bun.spawnSync(
    ['git', 'merge-base', '--is-ancestor', sha, 'origin/main'],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  if (result.exitCode > 1) throw new Error(result.stderr.toString());
  return result.exitCode === 0;
}

function patchEquivalent(sha: string): boolean {
  const result = Bun.spawnSync(['git', 'cherry', 'origin/main', sha], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return !result.stdout
    .toString()
    .split('\n')
    .some((line) => line.startsWith('+'));
}

function ancestorOf(sha: string, ref: string): boolean {
  const result = Bun.spawnSync(
    ['git', 'merge-base', '--is-ancestor', sha, ref],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  if (result.exitCode > 1) throw new Error(result.stderr.toString());
  return result.exitCode === 0;
}

function integrated(sha: string): boolean {
  return included(sha) || patchEquivalent(sha);
}

function archivedUnderRecovery(sha: string): boolean {
  return git('for-each-ref', '--format=%(objectname)', 'refs/tags/recovery/')
    .split('\n')
    .some((recovery) => recovery !== '' && ancestorOf(sha, recovery));
}

const DAY_MS = 24 * 60 * 60 * 1000;

function idle(sha: string): boolean {
  const committedAt = Number(git('log', '-1', '--format=%ct', sha)) * 1000;
  if (!Number.isFinite(committedAt))
    throw new Error(`No commit time for ${sha}`);
  return Date.now() - committedAt >= IDLE_DAYS * DAY_MS;
}

function localBranches(): LocalBranch[] {
  return git(
    'for-each-ref',
    '--format=%(refname:short)%09%(objectname)%09%(worktreepath)',
    'refs/heads'
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, sha, worktree] = line.split('\t');
      if (!name || !sha) throw new Error('Invalid branch inventory');
      return { name, sha, worktree: worktree || null };
    });
}

function remoteHeads(): Map<string, string> {
  const heads = new Map<string, string>();
  for (const line of git('ls-remote', '--heads', 'origin').split('\n')) {
    if (line === '') continue;
    const [sha, ref] = line.split(/\s+/u);
    const name = ref?.replace(/^refs\/heads\//u, '');
    if (!sha || !name) throw new Error(`Invalid remote head: ${line}`);
    heads.set(name, sha);
  }
  return heads;
}

function pullRequestDecision(
  branch: LocalBranch,
  remoteSha: string | null,
  context: AuditContext
): HygieneDecision {
  const pulls = parseJsonArray(
    command(context.gh, [
      'pr',
      'list',
      '--repo',
      context.repo,
      '--head',
      branch.name,
      '--state',
      'all',
      '--limit',
      '1000',
      '--json',
      'state,headRefOid,baseRefName,mergeCommit',
    ]),
    isHygienePull,
    'pull request'
  );
  const proof = pulls.find(
    (pull) =>
      pull.state === 'MERGED' &&
      pull.headRefOid === branch.sha &&
      pull.baseRefName === 'main'
  );
  return hygieneDecision({
    ...branch,
    pulls,
    remoteSha,
    mergeIncluded: proof?.mergeCommit ? included(proof.mergeCommit.oid) : false,
    integrated: false,
    archived: false,
    idle: idle(branch.sha),
  });
}

function auditBranch(
  branch: LocalBranch,
  context: AuditContext
): HygieneDecision {
  if (branch.name === 'main') return { reason: 'default branch', force: false };
  if (branch.worktree !== null)
    return {
      reason: `worktree still attached: ${branch.worktree}`,
      force: false,
    };
  const remoteSha = context.remotes.get(branch.name) ?? null;
  const onMain = integrated(branch.sha);
  const archived = archivedUnderRecovery(branch.sha);
  if (onMain || archived)
    return hygieneDecision({
      ...branch,
      pulls: [],
      remoteSha,
      mergeIncluded: onMain,
      integrated: onMain,
      archived,
      idle: idle(branch.sha),
    });
  return pullRequestDecision(branch, remoteSha, context);
}

function openPullHeads(gh: string, repo: string): Set<string> {
  return new Set(
    parseJsonArray(
      command(gh, [
        'pr',
        'list',
        '--repo',
        repo,
        '--state',
        'open',
        '--limit',
        '1000',
        '--json',
        'headRefName',
      ]),
      isOpenPull,
      'open pull request'
    ).map((pull) => pull.headRefName)
  );
}

function dropBranchConfig(name: string): void {
  const result = Bun.spawnSync(
    ['git', 'config', '--local', '--remove-section', `branch.${name}`],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  if (
    result.exitCode !== 0 &&
    !result.stderr.toString().includes('no such section')
  )
    throw new Error(result.stderr.toString().trim());
}

function dropStaleBranchConfig(): void {
  const live = new Set(localBranches().map((branch) => branch.name));
  const listed = Bun.spawnSync(
    ['git', 'config', '--local', '--name-only', '--get-regexp', '^branch\\.'],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  if (listed.exitCode !== 0) {
    if (listed.stdout.toString().trim() === '') return;
    throw new Error(listed.stderr.toString().trim());
  }
  const stale = new Set<string>();
  for (const key of listed.stdout.toString().split('\n')) {
    if (key === '') continue;
    const match = /^branch\.(.*)\.[^.]+$/u.exec(key);
    if (!match?.[1] || live.has(match[1])) continue;
    stale.add(match[1]);
  }
  for (const name of stale) dropBranchConfig(name);
}

function deleteBranch(branch: InventoryEntry): void {
  if (git('rev-parse', `refs/heads/${branch.name}`) !== branch.sha)
    throw new Error(`Branch advanced during cleanup: ${branch.name}`);
  const soft = Bun.spawnSync(['git', 'branch', '-d', branch.name], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (soft.exitCode !== 0) {
    if (!branch.force) throw new Error(soft.stderr.toString().trim());
    git('branch', '-D', branch.name);
  }
  dropBranchConfig(branch.name);
}

function report(entry: Record<string, string>): void {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

function settleBranch(branch: InventoryEntry, apply: boolean): void {
  if (branch.reason !== null) {
    report({ branch: branch.name, action: 'retained', reason: branch.reason });
    return;
  }
  if (apply) deleteBranch(branch);
  report({
    branch: branch.name,
    action: apply ? 'deleted' : 'eligible',
    sha: branch.sha,
  });
}

export function gitHygiene(apply: boolean): void {
  git('fetch', '--prune', 'origin');
  git('fetch', 'origin', 'refs/tags/recovery/*:refs/tags/recovery/*');
  const repo = githubRepository(git('remote', 'get-url', 'origin'));
  const gh = authenticatedGithubCli();
  const openHeads = openPullHeads(gh, repo);
  const context: AuditContext = { repo, gh, remotes: remoteHeads() };
  const inventory: InventoryEntry[] = localBranches().map((branch) => ({
    ...branch,
    ...(openHeads.has(branch.name)
      ? { reason: 'open PR', force: false }
      : auditBranch(branch, context)),
  }));
  for (const branch of inventory) settleBranch(branch, apply);
  git('worktree', 'prune', ...(apply ? [] : ['--dry-run']), '--verbose');
  if (!apply) return;
  dropStaleBranchConfig();
  git('reflog', 'expire', '--expire-unreachable=now', '--all');
  git('gc', '--prune=now');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--apply'))
    throw new Error('Usage: git:hygiene [--apply]');
  gitHygiene(args.includes('--apply'));
}
