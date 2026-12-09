import type { FactoryConfig } from './factory-config';
import type { FactoryDeps, TextFiles } from './factory-context';
import { TEST_CONFIG, TEST_INSTRUCTIONS } from './factory-fake-config';
import {
  addComment,
  addIssue,
  addPull,
  type FakeState,
  fakeState,
  nextId,
} from './factory-fake-state';
import type { FactoryGit, LocalCommit } from './factory-git';
import type {
  FactoryGitHub,
  LabelSpec,
  NewPull,
  NewReview,
} from './factory-github';
import { inferVendor } from './factory-provenance';
import type { CommandResult } from './factory-shell';

function labelsOf(state: FakeState, number: number): readonly string[] {
  return (
    state.issues.get(number)?.labels ?? state.pulls.get(number)?.labels ?? []
  );
}

function setLabels(
  state: FakeState,
  number: number,
  labels: readonly string[]
): void {
  const issue = state.issues.get(number);
  if (issue !== undefined) state.issues.set(number, { ...issue, labels });
  const pull = state.pulls.get(number);
  if (pull !== undefined) state.pulls.set(number, { ...pull, labels });
}

async function passGate(state: FakeState): Promise<void> {
  if (state.gate.size <= 1) return;
  await new Promise<void>((resolve) => {
    state.gate.waiting.push(resolve);
    if (state.gate.waiting.length >= state.gate.size) {
      for (const release of state.gate.waiting.splice(0)) release();
      state.gate.size = 0;
    }
  });
}

function comments(state: FakeState, login: string) {
  const author = (association?: string) => ({
    author: login,
    association:
      association ?? (state.collaborators.has(login) ? 'COLLABORATOR' : 'NONE'),
  });
  return {
    comments: async (number: number) =>
      [...state.comments.values()].filter(
        (comment) => comment.target === number
      ),
    comment: async (id: number) => state.comments.get(id),
    createComment: async (number: number, body: string) => {
      state.calls.push(`comment #${String(number)}`);
      return addComment(state, number, {
        body,
        ...author(login === 'owner' ? 'OWNER' : undefined),
      });
    },
    updateComment: async (id: number, body: string) => {
      const existing = state.comments.get(id);
      if (existing === undefined) throw new Error(`no comment ${String(id)}`);
      if (existing.author !== login)
        throw new Error('cannot edit another user comment');
      state.comments.set(id, { ...existing, body });
    },
  };
}

function labels(state: FakeState) {
  return {
    addLabels: async (number: number, names: readonly string[]) => {
      state.calls.push(`label #${String(number)} +${names.join(',')}`);
      setLabels(state, number, [
        ...new Set([...labelsOf(state, number), ...names]),
      ]);
    },
    removeLabel: async (number: number, name: string) => {
      setLabels(
        state,
        number,
        labelsOf(state, number).filter((label) => label !== name)
      );
    },
    labels: async () => [...state.labels],
    createLabel: async (label: LabelSpec) => {
      state.calls.push(`create label ${label.name}`);
      state.labels.add(label.name);
    },
  };
}

function refs(state: FakeState) {
  return {
    branchHead: async (branch: string) => {
      const sha = state.branches.get(branch);
      const commit = sha === undefined ? undefined : state.commits.get(sha);
      if (sha === undefined || commit === undefined) return undefined;
      return { sha, tree: commit.tree, date: commit.date };
    },
    createCommit: async (commit: {
      message: string;
      tree: string;
      parents: readonly string[];
    }) => {
      const sha = `c${String(nextId(state))}`;
      state.commits.set(sha, {
        tree: commit.tree,
        date: state.clock.now.toISOString(),
        message: commit.message,
      });
      return sha;
    },
    createBranch: async (
      branch: string,
      sha: string
    ): Promise<'created' | 'exists'> => {
      if (state.branches.has(branch)) return 'exists';
      state.branches.set(branch, sha);
      state.calls.push(`create ${branch}`);
      return 'created';
    },
    deleteBranch: async (branch: string) => {
      if (state.branches.delete(branch)) state.calls.push(`delete ${branch}`);
    },
    branches: async (prefix: string) => {
      await passGate(state);
      return [...state.branches.entries()]
        .filter(([branch]) => branch.startsWith(prefix))
        .map(([branch, sha]) => ({ branch, sha }));
    },
  };
}

function pulls(state: FakeState) {
  return {
    openPulls: async () =>
      [...state.pulls.values()].filter((pull) => pull.open),
    pull: async (number: number) => {
      const pull = state.pulls.get(number);
      if (pull === undefined) throw new Error(`no pull ${String(number)}`);
      return pull;
    },
    createPull: async (pull: NewPull) => {
      state.calls.push(
        pull.draft ? `open draft pull ${pull.head}` : `open pull ${pull.head}`
      );
      return addPull(state, {
        headRef: pull.head,
        title: pull.title,
        body: pull.body,
        labels: [],
        isDraft: pull.draft ?? false,
        autoMerge: false,
      }).number;
    },
    enableAutoMerge: async (number: number, deleteBranch: boolean) => {
      state.calls.push(
        `auto-merge #${String(number)}${deleteBranch ? ' delete-branch' : ''}`
      );
      state.autoMerge.set(number, deleteBranch);
    },
    disableAutoMerge: async (number: number) => {
      state.calls.push(`disable-auto-merge #${String(number)}`);
      state.autoMerge.delete(number);
      const pull = state.pulls.get(number);
      if (pull !== undefined)
        state.pulls.set(number, { ...pull, autoMerge: false });
    },
    closePull: async (number: number) => {
      state.calls.push(`close pull #${String(number)}`);
      const pull = state.pulls.get(number);
      if (pull !== undefined) state.pulls.set(number, { ...pull, open: false });
    },
    mergeQueueEnabled: async () => state.queue.enabled,
    updateBranch: async (number: number) => {
      state.calls.push(`update-branch #${String(number)}`);
    },
    failedLog: async (url: string) => state.logs.get(url) ?? '',
  };
}

function reviewMethods(state: FakeState, login: string) {
  return {
    pullFiles: async (number: number) => state.pullFiles.get(number) ?? [],
    pullDiff: async (number: number) => state.pullDiffs.get(number) ?? '',
    pullReviews: async (number: number) => state.reviews.get(number) ?? [],
    submitReview: async (number: number, review: NewReview) => {
      state.calls.push(`review #${String(number)} ${review.event}`);
      const existing = state.reviews.get(number) ?? [];
      state.reviews.set(number, [
        ...existing,
        {
          state: review.event === 'APPROVE' ? 'APPROVED' : 'CHANGES_REQUESTED',
          commitId: review.commitId,
          author: login,
          body: review.body,
        },
      ]);
    },
  };
}

function fakeGitHub(state: FakeState, login: string): FactoryGitHub {
  return {
    viewer: async () => login,
    canPush: async () => state.collaborators.has(login),
    openIssues: async () =>
      [...state.issues.values()].filter((issue) => issue.open),
    issuesSince: async () => [...state.issues.values()],
    issue: async (number) => {
      const issue = state.issues.get(number);
      if (issue === undefined) throw new Error(`no issue ${String(number)}`);
      return issue;
    },
    createIssue: async (issue) => {
      state.calls.push(`create issue ${issue.title}`);
      return addIssue(state, {
        ...issue,
        author: login,
        createdAt: state.clock.now.toISOString(),
      }).number;
    },
    closeIssue: async (number) => {
      const issue = state.issues.get(number);
      if (issue !== undefined)
        state.issues.set(number, { ...issue, open: false });
    },
    ...comments(state, login),
    ...labels(state),
    ...refs(state),
    ...pulls(state),
    ...reviewMethods(state, login),
  };
}

type Worktree = {
  branch: string | undefined;
  base: string;
  commits: LocalCommit[];
  dirty: string[];
  changed: string[];
};

type FakeGitState = {
  readonly worktrees: Map<string, Worktree>;
  readonly failAdd: { value: boolean };
  readonly rejectPush: { value: boolean };
};

function fakeGitState(): FakeGitState {
  return {
    worktrees: new Map(),
    failAdd: { value: false },
    rejectPush: { value: false },
  };
}

function tree(git: FakeGitState, cwd: string): Worktree {
  const found = git.worktrees.get(cwd);
  if (found === undefined) throw new Error(`no worktree at ${cwd}`);
  return found;
}

export function commit(
  git: FakeGitState,
  cwd: string,
  message: string,
  files: readonly string[]
): void {
  const worktree = tree(git, cwd);
  worktree.commits.push({
    sha: `local-${String(worktree.commits.length + 1)}`,
    message,
  });
  worktree.changed.push(...files);
}

function fakeGit(state: FakeState, git: FakeGitState): FactoryGit {
  return {
    topLevel: async () => '/repo',
    gitDir: async (cwd) => `${cwd}/.git`,
    fetch: async (_cwd, ref) => {
      const sha = state.branches.get(ref);
      if (sha === undefined) throw new Error(`no remote branch ${ref}`);
      return sha;
    },
    addWorktree: async (_cwd, request) => {
      if (git.failAdd.value) throw new Error('worktree add failed');
      const base = state.branches.get(request.remoteRef) ?? '';
      git.worktrees.set(request.path, {
        branch: request.branch,
        base,
        commits: [],
        dirty: [],
        changed: [],
      });
    },
    removeWorktree: async (_cwd, path) => {
      git.worktrees.delete(path);
    },
    dirty: async (cwd) => tree(git, cwd).dirty,
    changedFiles: async (cwd) => tree(git, cwd).changed,
    commitsSince: async (cwd) => tree(git, cwd).commits,
    head: async (cwd) =>
      tree(git, cwd).commits.at(-1)?.sha ?? tree(git, cwd).base,
    push: async (cwd, branch) => {
      if (git.rejectPush.value) throw new Error('rejected');
      const worktree = tree(git, cwd);
      const sha = `pushed-${String(nextId(state))}`;
      state.commits.set(sha, {
        tree: 't',
        date: state.clock.now.toISOString(),
        message: worktree.commits.at(-1)?.message ?? '',
      });
      state.branches.set(branch, sha);
      state.calls.push(`push ${branch}`);
    },
    addTrailer: async (cwd, _base, trailer) => {
      const worktree = tree(git, cwd);
      worktree.commits = worktree.commits.map((entry) => ({
        ...entry,
        message: `${entry.message}\n\n${trailer}`,
      }));
      state.calls.push('add trailer');
    },
  };
}

function memoryFiles(): TextFiles & {
  readonly store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    read: (path) => store.get(path),
    write: (path, text) => {
      store.set(path, text);
    },
  };
}

export type FakeWorld = {
  readonly state: FakeState;
  readonly git: FakeGitState;
  readonly files: ReturnType<typeof memoryFiles>;
  readonly shellCalls: string[];
  readonly shellFailures: Map<string, CommandResult>;
  readonly logs: string[];
};

export function fakeWorld(): FakeWorld {
  return {
    state: fakeState(),
    git: fakeGitState(),
    files: memoryFiles(),
    shellCalls: [],
    shellFailures: new Map(),
    logs: [],
  };
}

export function fakeDeps(
  world: FakeWorld,
  options: {
    readonly config?: FactoryConfig;
    readonly login?: string;
    readonly platform?: string;
    readonly cli?: string;
    readonly model?: string;
    readonly vendor?: string;
    readonly meteredEnvKeys?: readonly string[];
    readonly cwd?: string;
  } = {}
): FactoryDeps {
  const login = options.login ?? 'alice';
  const platform = options.platform ?? 't3code';
  const cli = options.cli ?? 'claude';
  const model = options.model ?? 'claude-sonnet-4-6';
  const vendor = inferVendor(cli, model, options.vendor);
  return {
    config: options.config ?? TEST_CONFIG,
    gh: fakeGitHub(world.state, login),
    git: fakeGit(world.state, world.git),
    shell: async (command, cwd) => {
      world.shellCalls.push(`${cwd}: ${command}`);
      return (
        world.shellFailures.get(command) ?? {
          status: 0,
          stdout: 'ok',
          stderr: '',
        }
      );
    },
    files: world.files,
    now: () => world.state.clock.now,
    id: () => String(nextId(world.state)),
    provenance: { platform, cli, model, vendor },
    meteredEnvKeys: options.meteredEnvKeys ?? [],
    cwd: options.cwd ?? '/repo',
    worktreeRoot: '/worktrees',
    cli: 'bun /repo/libs/tools-harness-ts/scripts/factory.ts',
    instructionsFile: '/repo/libs/tools-harness-ts/factory/instructions.json',
    instructions: TEST_INSTRUCTIONS,
    log: (line) => {
      world.logs.push(line);
    },
  };
}
