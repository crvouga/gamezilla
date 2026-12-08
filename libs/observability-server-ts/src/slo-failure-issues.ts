import type { WorkItem, WorkItemsDocument } from './alert-work-items';
import { redact } from './alert-work-items';
import { renderWorkItem } from './alert-work-items-render';

export const SLO_FAILURE_LABEL = 'slo-failure';

export const FACTORY_READY_LABEL = 'agent-ready';

export const MAX_OPEN_SLO_ISSUES = 5;

export const RESOLVED_COOLDOWN_MS = 3 * 86_400_000;

const BODY_LIMIT = 60_000;
const MARKER = /<!-- slo-failure:(\S+) -->/;
const SINCE = /<!-- slo-failure-since:(\S+) -->/;

export type SloIssue = {
  readonly number: number;
  readonly body: string;
  readonly closedAtMs: number | null;
};

export type SloRun = { readonly url: string; readonly sha: string };

export type SloIssuePlan = {
  readonly create: readonly WorkItem[];
  readonly update: readonly {
    readonly issue: SloIssue;
    readonly item: WorkItem;
  }[];
  readonly close: readonly SloIssue[];
  readonly recentlyResolved: readonly WorkItem[];
  readonly overflow: readonly WorkItem[];
};

export function sloIssueTitle(item: WorkItem): string {
  return `SLO failing in ${item.environment}: ${item.title}`;
}

export function sloIssueId(body: string): string | null {
  return MARKER.exec(body)?.[1] ?? null;
}

function sinceOf(previous: string | null, now: string): string {
  return (previous === null ? null : SINCE.exec(previous)?.[1]) ?? now;
}

export function formatSloIssue(input: {
  readonly item: WorkItem;
  readonly run: SloRun;
  readonly previous: string | null;
  readonly generatedAt: string;
}): string {
  const { item, run } = input;
  const body = [
    `<!-- slo-failure:${item.id} -->`,
    `<!-- slo-failure-since:${sinceOf(input.previous, input.generatedAt)} -->`,
    '',
    `The daily Health run found an objective failing in **${item.environment}**. Run: ${run.url} (commit \`${run.sha}\`).`,
    '',
    'Find why real traffic is bad, fix the cause in the product on one pull request, and pin it with a regression test. Do not loosen the objective, its target, its window or its alert policy to make it pass. Objectives measure a window, so a correct fix can take days to show; when the Evidence below shows the cause is already fixed on `main`, close this issue as fixed with that evidence. This issue is closed automatically once Health sees the objective met.',
    '',
    renderWorkItem(item),
  ].join('\n');
  return redact(body).slice(0, BODY_LIMIT);
}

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

export function planSloIssues(input: {
  readonly document: WorkItemsDocument;
  readonly open: readonly SloIssue[];
  readonly closed: readonly SloIssue[];
  readonly nowMs: number;
}): SloIssuePlan {
  const { document, nowMs } = input;
  const openById = new Map(
    input.open.flatMap((issue) => {
      const id = sloIssueId(issue.body);
      return id === null ? [] : [[id, issue] as const];
    })
  );
  const failingIds = new Set(document.items.map((item) => item.id));
  const update = document.items.flatMap((item) => {
    const issue = openById.get(item.id);
    return issue === undefined ? [] : [{ issue, item }];
  });
  const fresh = document.items.filter((item) => !openById.has(item.id));
  const recentlyResolved = fresh.filter((item) =>
    recentlyClosed(input.closed, item.id, nowMs)
  );
  const wanted = fresh.filter((item) => !recentlyResolved.includes(item));
  const close = [...openById]
    .filter(([id]) => !failingIds.has(id))
    .filter(([id]) => document.environments.includes(id.split(':')[0] ?? ''))
    .map(([, issue]) => issue);
  const room = Math.max(
    0,
    MAX_OPEN_SLO_ISSUES - (openById.size - close.length)
  );
  return {
    create: wanted.slice(0, room),
    update,
    close,
    recentlyResolved,
    overflow: wanted.slice(room),
  };
}
