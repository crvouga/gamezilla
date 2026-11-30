// @io-wall-ok
import {
  closeFailureIssue,
  createFailureIssue,
  ensureLabel,
  type OpenIssue,
  openFailureIssues,
  updateFailureIssue,
  withRedHistory,
} from './ci-failure-issue';
import type { FailedTask, Verdict } from './verify-verdict';

export const CHECK_ISSUE_PREFIX = 'Release check failing on main: ';

export const MAX_CHECK_ISSUES = 20;

export type FailedCheck = FailedTask & { readonly suite: string };

export function checkIssueTitle(taskId: string): string {
  return `${CHECK_ISSUE_PREFIX}${taskId}`;
}

export function failedChecks(verdict: Verdict): readonly FailedCheck[] {
  return verdict.suites.flatMap((suite) =>
    suite.failed.map((task) => ({ ...task, suite: suite.name }))
  );
}

export function verdictNamesEveryCheck(verdict: Verdict): boolean {
  return (
    verdict.suites.length > 0 &&
    verdict.jobs.some(
      (job) => job.name === 'verify:start' && job.result === 'success'
    )
  );
}

export type CheckIssuePlan = {
  readonly create: readonly FailedCheck[];
  readonly update: readonly {
    readonly issue: OpenIssue;
    readonly check: FailedCheck;
  }[];
  readonly close: readonly OpenIssue[];
  readonly overflow: readonly FailedCheck[];
};

export function planCheckIssues(
  verdict: Verdict,
  open: readonly OpenIssue[]
): CheckIssuePlan {
  const issues = new Map(
    open
      .filter((issue) => issue.title.startsWith(CHECK_ISSUE_PREFIX))
      .map((issue) => [issue.title.slice(CHECK_ISSUE_PREFIX.length), issue])
  );
  const failed = failedChecks(verdict);
  const decided = failed.filter((check) => check.reason === 'failed');
  const update = decided.flatMap((check) => {
    const issue = issues.get(check.taskId);
    return issue ? [{ issue, check }] : [];
  });
  const fresh = decided.filter((check) => !issues.has(check.taskId));
  const failing = new Set(failed.map((check) => check.taskId));
  const close = verdictNamesEveryCheck(verdict)
    ? [...issues].flatMap(([taskId, issue]) =>
        failing.has(taskId) ? [] : [issue]
      )
    : [];
  const room = Math.max(0, MAX_CHECK_ISSUES - (issues.size - close.length));
  return {
    create: fresh.slice(0, room),
    update,
    close,
    overflow: fresh.slice(room),
  };
}

export type CheckRun = { readonly url: string; readonly sha: string };

function whereToRead(check: FailedCheck): string {
  return check.shard === null
    ? 'the run summary'
    : `the log of \`verify:shards (${String(check.shard)})\``;
}

export function formatCheckIssue(check: FailedCheck, run: CheckRun): string {
  return [
    `## ❌ \`${check.taskId}\``,
    '',
    'This check fails in Release verification on `main`. Pull requests do not run it, so it stays red, and Release stays blocked, until it is fixed here.',
    '',
    '| | |',
    '|---|---|',
    `| Suite | ${check.suite} |`,
    `| Result | ${check.reason} (exit ${String(check.exitCode)}) |`,
    `| Commit | \`${run.sha}\` |`,
    `| Newest red run | ${run.url} |`,
    `| Evidence | ${whereToRead(check)} |`,
    `| Run it | \`bunx turbo run ${check.taskId}\` |`,
    '',
    'Read the failure in the log, fix the root cause on one pull request, and pin what broke as a regression. Dispatch Verify Nightly with `group=gate` on the branch to run the whole gate before merging. This issue closes when a Release on `main` verifies this check green.',
    '',
  ].join('\n');
}

export function syncCheckIssues(input: {
  readonly repository: string;
  readonly verdict: Verdict;
  readonly run: CheckRun;
  readonly owner: string;
}): CheckIssuePlan {
  const plan = planCheckIssues(
    input.verdict,
    openFailureIssues(input.repository)
  );
  if (plan.create.length > 0) ensureLabel(input.repository);
  for (const check of plan.create)
    createFailureIssue({
      repository: input.repository,
      title: checkIssueTitle(check.taskId),
      body: withRedHistory(
        formatCheckIssue(check, input.run),
        null,
        input.run.url
      ),
      owner: input.owner,
    });
  for (const { issue, check } of plan.update)
    updateFailureIssue(
      input.repository,
      issue.number,
      withRedHistory(
        formatCheckIssue(check, input.run),
        issue.body,
        input.run.url
      )
    );
  for (const issue of plan.close)
    closeFailureIssue(
      input.repository,
      issue.number,
      `Passing in Release verification of \`${input.run.sha}\`: ${input.run.url}`
    );
  return plan;
}
