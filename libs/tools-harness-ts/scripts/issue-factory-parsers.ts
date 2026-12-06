// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';

export type FactoryPass = 'solve' | 'merge';

export type FactoryReason =
  | 'opened'
  | 'reopened'
  | 'unlabeled'
  | 'backfill'
  | 'manual'
  | 'conflict'
  | 'checks-failed';

export type IssueView = {
  readonly number: number;
  readonly state: string;
  readonly labels: readonly string[];
  readonly updatedAt: string;
};

export type PullView = {
  readonly number: number;
  readonly nodeId: string;
  readonly state: string;
  readonly draft: boolean;
  readonly labels: readonly string[];
  readonly headRef: string;
  readonly headSha: string;
  readonly headRepository: string;
  readonly baseRepository: string;
  readonly baseRef: string;
  readonly body: string;
  readonly autoMerge: boolean;
  readonly mergeableState: string | null;
};

export type IssueEvent = {
  readonly kind: 'issue';
  readonly action: 'opened' | 'reopened' | 'unlabeled';
  readonly issue: IssueView;
  readonly removedLabel: string;
};

export type ChecksEvent = {
  readonly kind: 'checks-failed';
  readonly headBranch: string;
  readonly headSha: string;
  readonly conclusion: string;
  readonly sameRepository: boolean;
};

export type FactoryEvent =
  | IssueEvent
  | { readonly kind: 'pull'; readonly pull: PullView }
  | { readonly kind: 'push' }
  | { readonly kind: 'maintain' }
  | ChecksEvent;

export function readFactoryEvent(
  name: string,
  payload: unknown,
  repository: string
): FactoryEvent {
  if (name === 'push') return { kind: 'push' };
  if (name === 'workflow_dispatch') return { kind: 'maintain' };
  const root = readObject(payload, 'GitHub event');
  if (name === 'issues') return readIssueEvent(root);
  if (name === 'pull_request')
    return {
      kind: 'pull',
      pull: readPull(root['pull_request'], 'pull request'),
    };
  if (name === 'check_suite') return readChecks(root, repository);
  throw new TypeError(`unexpected factory event ${name}`);
}

function readIssueEvent(root: Readonly<Record<string, unknown>>): IssueEvent {
  const action = readString(root['action'], 'issue action');
  if (action !== 'opened' && action !== 'reopened' && action !== 'unlabeled')
    throw new TypeError(`unexpected issue action ${action}`);
  const removed =
    action === 'unlabeled'
      ? readString(readObject(root['label'], 'label')['name'], 'removed label')
      : '';
  return {
    kind: 'issue',
    action,
    issue: readIssue(root['issue'], 'issue'),
    removedLabel: removed,
  };
}

function readChecks(
  root: Readonly<Record<string, unknown>>,
  repository: string
): ChecksEvent {
  const suite = readObject(root['check_suite'], 'check suite');
  const requests = readArray(
    suite['pull_requests'],
    'check suite pull requests'
  );
  const foreign = requests.some(
    (entry) => headRepository(entry) !== repository
  );
  return {
    kind: 'checks-failed',
    headBranch: readString(suite['head_branch'], 'head branch'),
    headSha: readString(suite['head_sha'], 'head sha'),
    conclusion: readNullableString(suite['conclusion']),
    sameRepository: requests.length === 0 ? true : !foreign,
  };
}

export function readListedIssue(value: unknown): IssueView | undefined {
  const issue = readObject(value, 'issue');
  if ('pull_request' in issue) return undefined;
  return readIssue(value, 'issue');
}

export function readIssue(value: unknown, what: string): IssueView {
  const issue = readObject(value, what);
  if ('pull_request' in issue) throw new TypeError(`${what} is a pull request`);
  return {
    number: readPositive(issue['number'], `${what} number`),
    state: readString(issue['state'], `${what} state`),
    labels: readLabels(issue['labels'], `${what} labels`),
    updatedAt: readString(issue['updated_at'], `${what} updated_at`),
  };
}

export function readPull(value: unknown, what: string): PullView {
  const pull = readObject(value, what);
  const head = readObject(pull['head'], `${what} head`);
  const base = readObject(pull['base'], `${what} base`);
  return {
    number: readPositive(pull['number'], `${what} number`),
    nodeId: readString(pull['node_id'], `${what} node id`),
    state: readString(pull['state'], `${what} state`),
    draft: readBoolean(pull['draft'], `${what} draft`),
    labels: readLabels(pull['labels'], `${what} labels`),
    headRef: readString(head['ref'], `${what} head ref`),
    headSha: readString(head['sha'], `${what} head sha`),
    headRepository: repositoryName(head['repo']),
    baseRepository: repositoryName(base['repo']),
    baseRef: readString(base['ref'], `${what} base ref`),
    body: readNullableString(pull['body']),
    autoMerge: pull['auto_merge'] !== null && pull['auto_merge'] !== undefined,
    mergeableState:
      pull['mergeable_state'] === null || pull['mergeable_state'] === undefined
        ? null
        : readString(pull['mergeable_state'], `${what} mergeable state`),
  };
}

function headRepository(value: unknown): string {
  const pull = readObject(value, 'check suite pull request');
  return repositoryName(readObject(pull['head'], 'check suite head')['repo']);
}

function repositoryName(value: unknown): string {
  if (value === null || value === undefined) return '';
  return readString(readObject(value, 'repository')['full_name'], 'repository');
}

function readLabels(value: unknown, what: string): readonly string[] {
  return readArray(value, what).map((entry) =>
    readString(readObject(entry, what)['name'], `${what} name`)
  );
}

function readObject(
  value: unknown,
  what: string
): Readonly<Record<string, unknown>> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value))
    return Object.fromEntries(Object.entries(value));
  throw new TypeError(`${what} does not have the expected shape`);
}

function readArray(value: unknown, what: string): readonly unknown[] {
  if (Array.isArray(value)) return value;
  throw new TypeError(`${what} does not have the expected shape`);
}

function readString(value: unknown, what: string): string {
  if (typeof value === 'string' && value.length > 0) return value;
  throw new TypeError(`${what} does not have the expected shape`);
}

function readNullableString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  throw new TypeError('text does not have the expected shape');
}

function readBoolean(value: unknown, what: string): boolean {
  if (typeof value === 'boolean') return value;
  throw new TypeError(`${what} does not have the expected shape`);
}

function readPositive(value: unknown, what: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
    return value;
  throw new TypeError(`${what} does not have the expected shape`);
}

export function readPayloadText(path: string): string {
  return readFileSync(path, 'utf8');
}

export const CHECK_FAILURES = [
  'failure',
  'timed_out',
  'startup_failure',
] as const;

const GATE_LABEL_SET: ReadonlySet<string> = new Set([
  'needs-human',
  'do-not-merge',
  'wontfix',
  'duplicate',
  'invalid',
  'question',
]);
const HOLD_LABEL_SET: ReadonlySet<string> = new Set([
  'needs-human',
  'do-not-merge',
]);
const CHECK_FAILURE_SET: ReadonlySet<string> = new Set(CHECK_FAILURES);

export function isGateLabel(label: string): boolean {
  return GATE_LABEL_SET.has(label);
}

export function isFailureConclusion(conclusion: string): boolean {
  return CHECK_FAILURE_SET.has(conclusion);
}

export function hasHoldLabel(labels: readonly string[]): boolean {
  return labels.some((label) => HOLD_LABEL_SET.has(label));
}
