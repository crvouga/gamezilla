import type { WorkItem, WorkItemsDocument } from './alert-work-items';
import { redact } from './alert-work-items';
import { renderWorkItem } from './alert-work-items-render';
import {
  sloIssueMarker,
  sloIssueSince,
  sloIssueSinceMarker,
} from './slo-issue-marker';
import {
  type IssuePlan,
  planIssues,
  type SloIssue,
  type SloRun,
} from './slo-issue-plan';

const BODY_LIMIT = 60_000;

export type SloIssuePlan = IssuePlan<WorkItem>;

export function sloIssueTitle(item: WorkItem): string {
  return `SLO failing in ${item.environment}: ${item.title}`;
}

export function formatSloIssue(input: {
  readonly item: WorkItem;
  readonly run: SloRun;
  readonly previous: string | null;
  readonly generatedAt: string;
}): string {
  const { item, run } = input;
  const body = [
    sloIssueMarker(item.id),
    sloIssueSinceMarker(sloIssueSince(input.previous, input.generatedAt)),
    '',
    `The daily Health run found an objective failing in **${item.environment}**. Run: ${run.url} (commit \`${run.sha}\`).`,
    '',
    'Find why real traffic is bad, fix the cause in the product on one pull request, and pin it with a regression test. Do not loosen the objective, its target, its window or its alert policy to make it pass. Objectives measure a window, so a correct fix can take days to show; when the Evidence below shows the cause is already fixed on `main`, close this issue as fixed with that evidence. This issue is closed automatically once Health sees the objective met.',
    '',
    renderWorkItem(item),
  ].join('\n');
  return redact(body).slice(0, BODY_LIMIT);
}

export function sloItemIsPage(item: WorkItem): boolean {
  return item.checks.some((check) => check.severity === 'page');
}

export function planSloIssues(input: {
  readonly document: WorkItemsDocument;
  readonly open: readonly SloIssue[];
  readonly closed: readonly SloIssue[];
  readonly nowMs: number;
}): SloIssuePlan {
  return planIssues({
    failing: input.document.items.map((item) => ({ id: item.id, value: item })),
    open: input.open,
    closed: input.closed,
    nowMs: input.nowMs,
    mayClose: (id) =>
      input.document.environments.includes(id.split(':')[0] ?? ''),
  });
}
