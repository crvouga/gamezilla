import type {
  FactoryComment,
  FactoryIssue,
  FactoryPull,
  FactoryReview,
} from './factory-github';

type StoredComment = FactoryComment & { readonly target: number };

type StoredCommit = {
  readonly tree: string;
  readonly date: string;
  readonly message: string;
};

export type FakeState = {
  readonly issues: Map<number, FactoryIssue>;
  readonly pulls: Map<number, FactoryPull>;
  readonly pullFiles: Map<number, readonly string[]>;
  readonly pullDiffs: Map<number, string>;
  readonly reviews: Map<number, FactoryReview[]>;
  readonly comments: Map<number, StoredComment>;
  readonly branches: Map<string, string>;
  readonly commits: Map<string, StoredCommit>;
  readonly labels: Set<string>;
  readonly calls: string[];
  readonly autoMerge: Map<number, boolean>;
  readonly logs: Map<string, string>;
  readonly counter: { value: number };
  readonly clock: { now: Date };
  readonly queue: { enabled: boolean };
  readonly collaborators: Set<string>;
  readonly gate: { readonly waiting: (() => void)[]; size: number };
};

export function fakeState(now = '2026-12-07T12:00:00Z'): FakeState {
  const state: FakeState = {
    issues: new Map(),
    pulls: new Map(),
    pullFiles: new Map(),
    pullDiffs: new Map(),
    reviews: new Map(),
    comments: new Map(),
    branches: new Map(),
    commits: new Map(),
    labels: new Set(),
    calls: [],
    autoMerge: new Map(),
    logs: new Map(),
    counter: { value: 100 },
    clock: { now: new Date(now) },
    queue: { enabled: false },
    collaborators: new Set(['alice', 'bob', 'owner']),
    gate: { waiting: [], size: 0 },
  };
  state.commits.set('main0', { tree: 'tree0', date: now, message: 'root' });
  state.branches.set('main', 'main0');
  return state;
}

export function nextId(state: FakeState): number {
  state.counter.value += 1;
  return state.counter.value;
}

export function addIssue(
  state: FakeState,
  issue: Partial<FactoryIssue> & { readonly title: string }
): FactoryIssue {
  const number = issue.number ?? nextId(state);
  const stored: FactoryIssue = {
    number,
    title: issue.title,
    body: issue.body ?? '',
    labels: issue.labels ?? ['agent-ready'],
    author: issue.author ?? 'owner',
    createdAt:
      issue.createdAt ??
      `2026-12-01T00:00:${String(number % 60).padStart(2, '0')}Z`,
    open: issue.open ?? true,
  };
  state.issues.set(number, stored);
  return stored;
}

function pullOf(
  number: number,
  pull: Partial<FactoryPull> & { readonly headRef: string }
): FactoryPull {
  return {
    number,
    title: `PR ${String(number)}`,
    body: '',
    headSha: `head-${String(number)}`,
    labels: ['agent-generated'],
    author: 'owner',
    isDraft: false,
    open: true,
    mergeState: 'BLOCKED',
    autoMerge: true,
    checks: [],
    ...pull,
  };
}

export function addPull(
  state: FakeState,
  pull: Partial<FactoryPull> & { readonly headRef: string }
): FactoryPull {
  const stored = pullOf(pull.number ?? nextId(state), pull);
  state.pulls.set(stored.number, stored);
  if (!state.branches.has(stored.headRef)) {
    state.commits.set(stored.headSha, {
      tree: 't',
      date: '2026-12-01T00:00:00Z',
      message: 'work',
    });
    state.branches.set(stored.headRef, stored.headSha);
  }
  return stored;
}

export function addComment(
  state: FakeState,
  target: number,
  comment: Partial<FactoryComment> & { readonly body: string }
): number {
  const id = nextId(state);
  state.comments.set(id, {
    id,
    target,
    body: comment.body,
    author: comment.author ?? 'owner',
    association: comment.association ?? 'OWNER',
    createdAt: comment.createdAt ?? state.clock.now.toISOString(),
  });
  return id;
}

export function advance(state: FakeState, minutes: number): void {
  state.clock.now = new Date(state.clock.now.getTime() + minutes * 60_000);
}
