#!/usr/bin/env bun
// @io-wall-ok clock process environment
import { capture } from '@pkgs/os-server-ts/command';
import type {
  BranchCleanupPort,
  CleanupBranch,
  CleanupPull,
} from './branch-cleanup';
import { cleanupBranches } from './branch-cleanup';
import { branchComparison } from './branch-comparison';

const PULLS_PER_PAGE = 100;
const MAX_PULL_PAGES = 1000;

type PullRecord = { readonly pull: CleanupPull; readonly repo: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fieldOf(record: unknown, key: string): unknown {
  if (!isRecord(record) || !(key in record))
    throw new Error(`GitHub response has no ${key}`);
  return record[key];
}

function textField(record: unknown, key: string): string {
  const value = fieldOf(record, key);
  if (typeof value !== 'string')
    throw new Error(`GitHub response ${key} is not text`);
  return value;
}

function flagField(record: unknown, key: string): boolean {
  const value = fieldOf(record, key);
  if (typeof value !== 'boolean')
    throw new Error(`GitHub response ${key} is not a flag`);
  return value;
}

function nullableTextField(record: unknown, key: string): string | null {
  const value = fieldOf(record, key);
  if (value === null || typeof value === 'string') return value;
  throw new Error(`GitHub response ${key} is neither text nor null`);
}

function listOf(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error(`GitHub ${what} is not a list`);
  return value;
}

function ghText(args: readonly string[]): string {
  const result = capture('gh', args);
  if (result.status !== 0)
    throw new Error(`GitHub maintenance failed: ${result.stderr}`);
  return result.stdout;
}

function ghJson(args: readonly string[]): unknown {
  return JSON.parse(ghText(args));
}

async function archiveTip(root: string, sha: string): Promise<void> {
  const ref = `tags/recovery/${sha}`;
  const current = capture('gh', ['api', `${root}/git/ref/${ref}`]);
  if (current.status === 0) {
    const saved = textField(
      fieldOf(JSON.parse(current.stdout), 'object'),
      'sha'
    );
    if (saved !== sha) throw new Error(`Recovery tag ${ref} points elsewhere`);
    return;
  }
  if (!current.stderr.includes('(HTTP 404)'))
    throw new Error(`GitHub maintenance failed: ${current.stderr}`);
  ghText([
    'api',
    `${root}/git/refs`,
    '-f',
    `ref=refs/${ref}`,
    '-f',
    `sha=${sha}`,
  ]);
}

function toCleanupBranch(raw: unknown): CleanupBranch {
  return {
    name: textField(raw, 'name'),
    sha: textField(fieldOf(raw, 'commit'), 'sha'),
    protected: flagField(raw, 'protected'),
  };
}

function toPullRecord(raw: unknown): PullRecord {
  return {
    pull: {
      branch: textField(raw, 'branch'),
      sha: textField(raw, 'sha'),
      state: textField(raw, 'state'),
      merged: flagField(raw, 'merged'),
      baseBranch: textField(raw, 'baseBranch'),
      mergeSha: nullableTextField(raw, 'mergeSha'),
    },
    repo: textField(raw, 'repo'),
  };
}

function readBranches(root: string): CleanupBranch[] {
  return listOf(
    ghJson(['api', '--paginate', '--slurp', `${root}/branches?per_page=100`]),
    'branch pages'
  )
    .flatMap((page) => listOf(page, 'branch page'))
    .map(toCleanupBranch);
}

function pullsPageArgs(root: string, page: number): string[] {
  return [
    'api',
    `${root}/pulls?state=all&per_page=${PULLS_PER_PAGE}&page=${page}`,
    '--jq',
    'map({branch: .head.ref, sha: .head.sha, state: .state, merged: (.merged_at != null), baseBranch: .base.ref, mergeSha: .merge_commit_sha, repo: .head.repo.full_name})',
  ];
}

function readPulls(root: string, repo: string): CleanupPull[] {
  const all: PullRecord[] = [];
  for (let page = 1; page <= MAX_PULL_PAGES; page += 1) {
    const pulls = listOf(ghJson(pullsPageArgs(root, page)), 'pull list').map(
      toPullRecord
    );
    all.push(...pulls);
    if (pulls.length < PULLS_PER_PAGE)
      return all
        .filter((entry) => entry.repo === repo)
        .map((entry) => entry.pull);
  }
  throw new Error(
    `GitHub maintenance found more than ${MAX_PULL_PAGES} pages of pull requests`
  );
}

function refHeadSha(root: string, branch: string): string {
  return textField(
    fieldOf(
      ghJson(['api', `${root}/git/ref/heads/${encodeURIComponent(branch)}`]),
      'object'
    ),
    'sha'
  );
}

function commitTime(root: string, sha: string): number {
  const commit = ghJson(['api', `${root}/git/commits/${sha}`]);
  return Date.parse(textField(fieldOf(commit, 'committer'), 'date'));
}

async function removeBranch(
  repo: string,
  branch: string,
  expectedSha: string
): Promise<void> {
  const ref = `refs/heads/${branch}`;
  const result = capture('git', [
    '-c',
    'credential.helper=',
    '-c',
    'credential.helper=!gh auth git-credential',
    'push',
    `--force-with-lease=${ref}:${expectedSha}`,
    `https://github.com/${repo}.git`,
    `:${ref}`,
  ]);
  if (result.status !== 0)
    throw new Error(`Deleting branch ${branch} failed: ${result.stderr}`);
}

function githubPort(repo: string): BranchCleanupPort {
  const root = `repos/${repo}`;
  return {
    async defaultBranch() {
      return textField(ghJson(['api', root]), 'default_branch');
    },
    async branches() {
      return readBranches(root);
    },
    async pulls() {
      return readPulls(root, repo);
    },
    async compare(base, head) {
      return branchComparison(
        capture('gh', [
          'api',
          `${root}/compare/${encodeURIComponent(base)}...${head}`,
        ])
      );
    },
    async head(branch) {
      return refHeadSha(root, branch);
    },
    async committedAt(sha) {
      return commitTime(root, sha);
    },
    archive: (_branch, sha) => archiveTip(root, sha),
    now: () => Date.now(),
    async remove(branch, expectedSha) {
      await removeBranch(repo, branch, expectedSha);
    },
  };
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const repo =
    process.env['GITHUB_REPOSITORY'] ??
    textField(
      ghJson(['repo', 'view', '--json', 'nameWithOwner']),
      'nameWithOwner'
    );
  process.stdout.write(
    `Branches ${apply ? 'deleted' : 'eligible'}: ${JSON.stringify(await cleanupBranches(githubPort(repo), apply))}\n`
  );
}

if (import.meta.main) await main();
