// @io-wall-ok process
import { spawnSync } from 'node:child_process';
import {
  arrayOf,
  isSafeInteger,
  isString,
  objectOf,
  parseChecked,
} from './checked-shape';

export const CI_FAILURE_LABEL = 'ci-failure';

export function failureIssueTitle(workflow: string): string {
  return `${workflow} is failing on main`;
}

export function checkedIssueOutput(result: {
  readonly status: number | null;
  readonly stdout: string | null;
  readonly stderr: string | null;
}): string {
  if (result.status !== 0)
    throw new Error(
      `CI failure issue reporting failed: ${result.stderr || result.status}`
    );
  return result.stdout?.trim() ?? '';
}

export type IssueAction =
  | { readonly kind: 'create' }
  | { readonly kind: 'update'; readonly issue: string }
  | { readonly kind: 'close'; readonly issues: readonly string[] }
  | { readonly kind: 'none' };

export function issueAction(
  red: boolean,
  open: readonly string[]
): IssueAction {
  const current = open[0];
  if (current === undefined) return { kind: red ? 'create' : 'none' };
  return red
    ? { kind: 'update', issue: current }
    : { kind: 'close', issues: open };
}

const HISTORY = /<!-- ci-failure red-since=(\S+) red-runs=(\d+) -->/;

export function withRedHistory(
  markdown: string,
  previous: string | null,
  runUrl: string
): string {
  const history = previous === null ? null : HISTORY.exec(previous);
  const since = history?.[1] ?? runUrl;
  const before = history ? Number(history[2]) : 0;
  const repeated = previous?.includes(`<!-- ci-failure last-run=${runUrl} -->`);
  const runs = repeated ? Math.max(before, 1) : before + 1;
  return [
    markdown.trimEnd(),
    '',
    `Red since ${since}. Red runs since then: ${String(runs)}.`,
    '',
    `<!-- ci-failure red-since=${since} red-runs=${String(runs)} -->`,
    `<!-- ci-failure last-run=${runUrl} -->`,
    '',
  ].join('\n');
}

export type OpenIssue = {
  readonly number: string;
  readonly title: string;
  readonly body: string;
};

export function ghIssues(args: readonly string[]): string {
  return checkedIssueOutput(spawnSync('gh', args, { encoding: 'utf8' }));
}

export function openFailureIssues(repository: string): readonly OpenIssue[] {
  const found = parseChecked(
    arrayOf(
      objectOf({
        number: isSafeInteger,
        title: isString,
        body: isString,
      })
    ),
    ghIssues([
      'issue',
      'list',
      '--repo',
      repository,
      '--state',
      'open',
      '--label',
      CI_FAILURE_LABEL,
      '--limit',
      '500',
      '--json',
      'number,title,body',
    ]) || '[]',
    'open CI failure issues'
  );
  return found.map((issue) => ({
    number: String(issue.number),
    title: issue.title,
    body: issue.body,
  }));
}

export function ensureLabel(repository: string): void {
  ghIssues([
    'label',
    'create',
    CI_FAILURE_LABEL,
    '--repo',
    repository,
    '--color',
    'b60205',
    '--description',
    'A workflow failed on main; the factory repairs it',
    '--force',
  ]);
}

export function createFailureIssue(input: {
  readonly repository: string;
  readonly title: string;
  readonly body: string;
  readonly owner: string;
}): void {
  ghIssues([
    'issue',
    'create',
    '--repo',
    input.repository,
    '--title',
    input.title,
    '--label',
    CI_FAILURE_LABEL,
    ...(input.owner ? ['--assignee', input.owner] : []),
    '--body',
    input.body,
  ]);
}

export function updateFailureIssue(
  repository: string,
  issue: string,
  body: string
): void {
  ghIssues(['issue', 'edit', issue, '--repo', repository, '--body', body]);
}

export function closeFailureIssue(
  repository: string,
  issue: string,
  comment: string
): void {
  ghIssues([
    'issue',
    'close',
    issue,
    '--repo',
    repository,
    '--comment',
    comment,
  ]);
}

export function fileFailureIssue(input: {
  readonly repository: string;
  readonly title: string;
  readonly markdown: string;
  readonly red: boolean;
  readonly owner: string;
  readonly runUrl: string;
}): IssueAction {
  const open = openFailureIssues(input.repository).filter(
    (issue) => issue.title === input.title
  );
  const action = issueAction(
    input.red,
    open.map((issue) => issue.number)
  );
  const body = withRedHistory(
    input.markdown,
    open[0]?.body ?? null,
    input.runUrl
  );
  if (action.kind === 'create') {
    ensureLabel(input.repository);
    createFailureIssue({ ...input, body });
  } else if (action.kind === 'update') {
    updateFailureIssue(input.repository, action.issue, body);
  } else if (action.kind === 'close') {
    for (const issue of action.issues)
      closeFailureIssue(input.repository, issue, input.markdown);
  }
  return action;
}
