import { isAbsolute, join } from 'node:path';
import { type Runner, runChecked } from './factory-shell';

export type WorktreeRequest = {
  readonly path: string;
  readonly branch: string | undefined;
  readonly remoteRef: string;
};

export type LocalCommit = {
  readonly sha: string;
  readonly message: string;
};

export type FactoryGit = {
  readonly topLevel: (cwd: string) => Promise<string>;
  readonly gitDir: (cwd: string) => Promise<string>;
  readonly fetch: (cwd: string, ref: string) => Promise<string>;
  readonly addWorktree: (
    cwd: string,
    request: WorktreeRequest
  ) => Promise<void>;
  readonly removeWorktree: (cwd: string, path: string) => Promise<void>;
  readonly dirty: (cwd: string) => Promise<readonly string[]>;
  readonly changedFiles: (
    cwd: string,
    base: string
  ) => Promise<readonly string[]>;
  readonly commitsSince: (
    cwd: string,
    base: string
  ) => Promise<readonly LocalCommit[]>;
  readonly head: (cwd: string) => Promise<string>;
  readonly push: (cwd: string, branch: string) => Promise<void>;
  readonly addTrailer: (
    cwd: string,
    base: string,
    trailer: string
  ) => Promise<void>;
};

function lines(text: string): readonly string[] {
  return text.split('\n').filter((line) => line.trim() !== '');
}

type Git = (cwd: string, args: readonly string[]) => Promise<string>;

function readGit(git: Git) {
  const trimmed = async (cwd: string, args: readonly string[]) =>
    (await git(cwd, args)).trim();
  return {
    topLevel: (cwd: string) => trimmed(cwd, ['rev-parse', '--show-toplevel']),
    gitDir: async (cwd: string) => {
      const dir = await trimmed(cwd, ['rev-parse', '--git-dir']);
      return isAbsolute(dir) ? dir : join(cwd, dir);
    },
    head: (cwd: string) => trimmed(cwd, ['rev-parse', 'HEAD']),
    dirty: async (cwd: string) =>
      lines(await git(cwd, ['status', '--porcelain'])),
  };
}

async function releaseBranchWorktree(
  git: Git,
  cwd: string,
  branch: string
): Promise<void> {
  await git(cwd, ['worktree', 'prune']);
  const list = await git(cwd, ['worktree', 'list', '--porcelain']);
  const target = `branch refs/heads/${branch}`;
  let currentPath: string | undefined;
  for (const line of list.split('\n')) {
    if (line.startsWith('worktree '))
      currentPath = line.slice('worktree '.length).trim();
    else if (line === target && currentPath !== undefined)
      await git(cwd, ['worktree', 'remove', '--force', currentPath]);
    else if (line.trim() === '') currentPath = undefined;
  }
}

function writeGit(git: Git) {
  return {
    fetch: async (cwd: string, ref: string) => {
      await git(cwd, [
        'fetch',
        '--quiet',
        'origin',
        `+refs/heads/${ref}:refs/remotes/origin/${ref}`,
      ]);
      return (
        await git(cwd, ['rev-parse', `refs/remotes/origin/${ref}`])
      ).trim();
    },
    addWorktree: async (cwd: string, request: WorktreeRequest) => {
      if (request.branch !== undefined)
        await releaseBranchWorktree(git, cwd, request.branch);
      const start = `refs/remotes/origin/${request.remoteRef}`;
      const args =
        request.branch === undefined
          ? ['worktree', 'add', '--detach', request.path, start]
          : ['worktree', 'add', '-B', request.branch, request.path, start];
      await git(cwd, args);
      if (request.branch !== undefined)
        await git(request.path, [
          'branch',
          `--set-upstream-to=origin/${request.remoteRef}`,
        ]);
    },
    removeWorktree: async (cwd: string, path: string) => {
      await git(cwd, ['worktree', 'remove', '--force', path]);
    },
    push: async (cwd: string, branch: string) => {
      await git(cwd, ['push', 'origin', `HEAD:refs/heads/${branch}`]);
    },
  };
}

function historyGit(git: Git) {
  return {
    changedFiles: async (cwd: string, base: string) =>
      lines(
        await git(cwd, [
          'diff',
          '--name-only',
          '--no-renames',
          `${base}...HEAD`,
        ])
      ),
    commitsSince: async (cwd: string, base: string) =>
      (await git(cwd, ['log', '--format=%H%x1f%B%x1e', `${base}..HEAD`]))
        .split('\u001e')
        .map((entry) => entry.trim())
        .filter((entry) => entry !== '')
        .map((entry) => {
          const [sha = '', message = ''] = entry.split('\u001f');
          return { sha: sha.trim(), message: message.trim() };
        }),
    addTrailer: async (cwd: string, base: string, trailer: string) => {
      await git(cwd, [
        '-c',
        'core.hooksPath=/dev/null',
        'rebase',
        '--quiet',
        '--rebase-merges',
        base,
        '--exec',
        `git -c core.hooksPath=/dev/null commit --quiet --amend --no-edit --no-verify --trailer '${trailer.replaceAll("'", '')}'`,
      ]);
    },
  };
}

export function shellGit(run: Runner): FactoryGit {
  const git: Git = (cwd, args) => runChecked(run, 'git', args, { cwd });
  return { ...readGit(git), ...writeGit(git), ...historyGit(git) };
}
