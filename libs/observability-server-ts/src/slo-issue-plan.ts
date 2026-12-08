import { sloIssueId } from './slo-issue-marker';

export const MAX_OPEN_SLO_ISSUES = 5;

export const RESOLVED_COOLDOWN_MS = 3 * 86_400_000;

export type SloIssue = {
  readonly number: number;
  readonly body: string;
  readonly closedAtMs: number | null;
};

export type SloRun = { readonly url: string; readonly sha: string };

export type Keyed<Value> = { readonly id: string; readonly value: Value };

export type IssuePlan<Value> = {
  readonly create: readonly Value[];
  readonly update: readonly {
    readonly issue: SloIssue;
    readonly value: Value;
  }[];
  readonly close: readonly SloIssue[];
  readonly recentlyResolved: readonly Value[];
  readonly overflow: readonly Value[];
};

function recentlyClosed(
  closed: readonly SloIssue[],
  id: string,
  nowMs: number
): boolean {
  return closed.some(
    (issue) =>
      sloIssueId(issue.body) === id &&
      issue.closedAtMs !== null &&
      nowMs - issue.closedAtMs < RESOLVED_COOLDOWN_MS
  );
}

export function planIssues<Value>(input: {
  readonly failing: readonly Keyed<Value>[];
  readonly open: readonly SloIssue[];
  readonly closed: readonly SloIssue[];
  readonly nowMs: number;
  readonly mayClose: (id: string) => boolean;
}): IssuePlan<Value> {
  const openById = new Map(
    input.open.flatMap((issue) => {
      const id = sloIssueId(issue.body);
      return id === null ? [] : [[id, issue] as const];
    })
  );
  const failingIds = new Set(input.failing.map((entry) => entry.id));
  const update = input.failing.flatMap(({ id, value }) => {
    const issue = openById.get(id);
    return issue === undefined ? [] : [{ issue, value }];
  });
  const fresh = input.failing.filter((entry) => !openById.has(entry.id));
  const held = fresh.filter((entry) =>
    recentlyClosed(input.closed, entry.id, input.nowMs)
  );
  const wanted = fresh.filter((entry) => !held.includes(entry));
  const close = [...openById]
    .filter(([id]) => !failingIds.has(id) && input.mayClose(id))
    .map(([, issue]) => issue);
  const room = Math.max(
    0,
    MAX_OPEN_SLO_ISSUES - (openById.size - close.length)
  );
  return {
    create: wanted.slice(0, room).map((entry) => entry.value),
    update,
    close,
    recentlyResolved: held.map((entry) => entry.value),
    overflow: wanted.slice(room).map((entry) => entry.value),
  };
}
