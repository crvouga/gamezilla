import {
  arrayOf,
  checked,
  type Guard,
  isAny,
  isBoolean,
  isSafeInteger,
  isString,
  objectOf,
  optional,
} from './checked-shape';
import type {
  CheckState,
  FactoryCheck,
  FactoryComment,
  FactoryIssue,
  FactoryPull,
  FactoryReview,
} from './factory-github';

const isNullableString: Guard<string | null> = (
  value
): value is string | null => value === null || isString(value);

const isLogin = objectOf({ login: isString });

const isNamed = objectOf({ name: isString });

const isRestIssue = objectOf({
  number: isSafeInteger,
  title: isString,
  body: optional(isNullableString),
  labels: arrayOf(isNamed),
  user: isLogin,
  created_at: isString,
  state: isString,
  pull_request: optional(isAny),
});

const isRestComment = objectOf({
  id: isSafeInteger,
  body: optional(isNullableString),
  user: isLogin,
  author_association: isString,
  created_at: isString,
});

const isRollupItem = objectOf({
  name: optional(isString),
  context: optional(isString),
  status: optional(isString),
  conclusion: optional(isNullableString),
  state: optional(isString),
  detailsUrl: optional(isNullableString),
  targetUrl: optional(isNullableString),
});

type RollupItem = typeof isRollupItem extends Guard<infer T> ? T : never;

const isGhPull = objectOf({
  number: isSafeInteger,
  title: isString,
  body: isString,
  headRefName: isString,
  headRefOid: isString,
  labels: arrayOf(isNamed),
  author: isLogin,
  isDraft: isBoolean,
  state: isString,
  mergeStateStatus: isString,
  autoMergeRequest: optional(isAny),
  statusCheckRollup: optional(arrayOf(isRollupItem)),
});

export const PULL_FIELDS =
  'number,title,body,headRefName,headRefOid,labels,author,isDraft,state,mergeStateStatus,autoMergeRequest,statusCheckRollup';

const PASSING = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

const FAILING = new Set([
  'FAILURE',
  'ERROR',
  'TIMED_OUT',
  'CANCELLED',
  'STARTUP_FAILURE',
  'ACTION_REQUIRED',
]);

function checkState(item: RollupItem): CheckState {
  if (item.status !== undefined && item.status !== 'COMPLETED')
    return 'pending';
  const outcome = item.conclusion ?? item.state ?? '';
  if (PASSING.has(outcome)) return 'pass';
  return FAILING.has(outcome) ? 'fail' : 'pending';
}

function toCheck(item: RollupItem): FactoryCheck {
  return {
    name: item.name ?? item.context ?? '',
    state: checkState(item),
    url: item.detailsUrl ?? item.targetUrl ?? '',
  };
}

function latestChecks(items: readonly RollupItem[]): readonly FactoryCheck[] {
  const byName = new Map<string, FactoryCheck>();
  for (const item of items) {
    const check = toCheck(item);
    byName.set(check.name, check);
  }
  return [...byName.values()];
}

export function toIssue(value: unknown): FactoryIssue {
  const issue = checked(isRestIssue, value, 'a GitHub issue');
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body ?? '',
    labels: issue.labels.map((label) => label.name),
    author: issue.user.login,
    createdAt: issue.created_at,
    open: issue.state === 'open',
  };
}

export function isPullRequestEntry(value: unknown): boolean {
  return (
    checked(isRestIssue, value, 'a GitHub issue').pull_request !== undefined
  );
}

export function toComment(value: unknown): FactoryComment {
  const comment = checked(isRestComment, value, 'a GitHub comment');
  return {
    id: comment.id,
    body: comment.body ?? '',
    author: comment.user.login,
    association: comment.author_association,
    createdAt: comment.created_at,
  };
}

export function toPull(value: unknown): FactoryPull {
  const pull = checked(isGhPull, value, 'a GitHub pull request');
  return {
    number: pull.number,
    title: pull.title,
    body: pull.body,
    headRef: pull.headRefName,
    headSha: pull.headRefOid,
    labels: pull.labels.map((label) => label.name),
    author: pull.author.login,
    isDraft: pull.isDraft,
    open: pull.state === 'OPEN',
    mergeState: pull.mergeStateStatus,
    autoMerge:
      pull.autoMergeRequest !== undefined && pull.autoMergeRequest !== null,
    checks: latestChecks(pull.statusCheckRollup ?? []),
  };
}

export function jsonLines(text: string): readonly unknown[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line): unknown => JSON.parse(line));
}

const isRestFile = objectOf({
  filename: isString,
  previous_filename: optional(isNullableString),
});

export function toChangedPaths(value: unknown): readonly string[] {
  const file = checked(isRestFile, value, 'a pull request file');
  return file.previous_filename
    ? [file.filename, file.previous_filename]
    : [file.filename];
}

const isRestReview = objectOf({
  state: isString,
  commit_id: optional(isNullableString),
  user: optional(isLogin),
  body: optional(isNullableString),
});

export function toReview(value: unknown): FactoryReview {
  const review = checked(isRestReview, value, 'a pull request review');
  return {
    state: review.state,
    commitId: review.commit_id ?? '',
    author: review.user?.login ?? '',
    body: review.body ?? '',
  };
}
