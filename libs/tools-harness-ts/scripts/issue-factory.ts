export const FACTORY_BRANCH_PREFIX = 'factory/issue-';
export const FACTORY_LABEL = 'agent-generated';
export const GATE_LABELS = [
  'needs-human',
  'do-not-merge',
  'wontfix',
  'duplicate',
  'invalid',
  'question',
] as const;
export const HOLD_LABELS = ['needs-human', 'do-not-merge'] as const;
export const CHECK_FAILURES = [
  'failure',
  'timed_out',
  'startup_failure',
] as const;

const CLOSING_KEYWORD =
  '\\b(?:clos(?:e|es|ed)|fix(?:|es|ed)|resolv(?:e|es|ed))\\s+#(\\d+)';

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

export type DispatchCommand = {
  readonly type: 'dispatch';
  readonly issue: number;
  readonly delivery: string;
  readonly reason: FactoryReason;
  readonly coalesce: string;
};

export type FactoryCommand =
  | DispatchCommand
  | {
      readonly type: 'append-close';
      readonly pull: number;
      readonly body: string;
    }
  | {
      readonly type: 'update-branch';
      readonly pull: number;
      readonly nodeId: string;
      readonly autoMerge: boolean;
      readonly issue: number | undefined;
      readonly headSha: string;
    }
  | {
      readonly type: 'enable-auto-merge';
      readonly pull: number;
      readonly nodeId: string;
    };

export type BranchUpdate = 'updated' | 'current' | 'conflict';

export type FactoryGitHub = {
  listOpenIssues(): Promise<readonly IssueView[]>;
  listOpenPulls(): Promise<readonly PullView[]>;
  getPull(number: number): Promise<PullView>;
  getIssue(number: number): Promise<IssueView | undefined>;
  setBody(number: number, body: string): Promise<void>;
  updateBranch(number: number): Promise<BranchUpdate>;
  enableAutoMerge(nodeId: string): Promise<void>;
  dispatch(command: DispatchCommand): Promise<void>;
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

export function factoryIssueNumber(ref: string): number | undefined {
  const match = /^factory\/issue-(\d+)(?:-|$)/.exec(ref);
  if (match === null) return undefined;
  const number = Number(match[1]);
  if (!Number.isSafeInteger(number) || number < 1) return undefined;
  return number;
}

export function hasGateLabel(labels: readonly string[]): boolean {
  return labels.some((label) =>
    (GATE_LABELS as readonly string[]).includes(label)
  );
}

export function hasHoldLabel(labels: readonly string[]): boolean {
  return labels.some((label) =>
    (HOLD_LABELS as readonly string[]).includes(label)
  );
}

export function closedIssueNumbers(body: string): readonly number[] {
  const numbers: number[] = [];
  for (const match of body.matchAll(new RegExp(CLOSING_KEYWORD, 'gi'))) {
    const number = Number(match[1]);
    if (Number.isSafeInteger(number) && number > 0) numbers.push(number);
  }
  return numbers;
}

export function closesIssue(body: string, issue: number): boolean {
  return closedIssueNumbers(body).includes(issue);
}

export function bodyWithClose(body: string, issue: number): string {
  const line = `Closes #${String(issue)}`;
  const trimmed = body.replace(/\s+$/u, '');
  if (trimmed.length === 0) return `${line}\n`;
  return `${trimmed}\n\n${line}\n`;
}

export function claimsIssue(pull: PullView, issue: number): boolean {
  if (pull.state !== 'open') return false;
  if (!sameRepository(pull)) return false;
  if (factoryIssueNumber(pull.headRef) === issue) return true;
  return closesIssue(pull.body, issue);
}

export function isFactoryPull(pull: PullView): boolean {
  return (
    pull.state === 'open' &&
    sameRepository(pull) &&
    (pull.labels.includes(FACTORY_LABEL) ||
      factoryIssueNumber(pull.headRef) !== undefined)
  );
}

export function commandsForIssue(
  issue: IssueView,
  action: IssueEvent['action'],
  removedLabel: string,
  pulls: readonly PullView[]
): readonly FactoryCommand[] {
  if (action === 'unlabeled' && !hasGateLabel([removedLabel])) return [];
  if (!admitsIssue(issue)) return [];
  if (pulls.some((pull) => claimsIssue(pull, issue.number))) return [];
  return [
    dispatchFor(
      issue.number,
      admitDelivery(issue, action, removedLabel),
      action,
      `admit-${String(issue.number)}`
    ),
  ];
}

export function commandsForChecks(
  event: ChecksEvent,
  issue: IssueView | undefined,
  pulls: readonly PullView[]
): readonly FactoryCommand[] {
  if (!event.sameRepository) return [];
  if (!(CHECK_FAILURES as readonly string[]).includes(event.conclusion))
    return [];
  const number = factoryIssueNumber(event.headBranch);
  if (number === undefined || issue === undefined) return [];
  if (!admitsIssue(issue)) return [];
  const held = pulls.some(
    (pull) =>
      claimsIssue(pull, number) &&
      sameRepository(pull) &&
      hasHoldLabel(pull.labels)
  );
  if (held) return [];
  return [
    dispatchFor(
      number,
      `check-${event.headSha}`,
      'checks-failed',
      `checks-${String(number)}`
    ),
  ];
}

export function commandsForPull(
  pull: PullView,
  pass: FactoryPass
): readonly FactoryCommand[] {
  if (!isFactoryPull(pull) || pull.draft || pull.baseRef !== 'main') return [];
  if (hasHoldLabel(pull.labels)) return [];
  const issue = factoryIssueNumber(pull.headRef);
  const commands: FactoryCommand[] = [];
  if (issue !== undefined && !closesIssue(pull.body, issue))
    commands.push({
      type: 'append-close',
      pull: pull.number,
      body: bodyWithClose(pull.body, issue),
    });
  if (pull.mergeableState === 'dirty') {
    if (pass === 'solve' && issue !== undefined)
      commands.push(conflictDispatch(pull, issue));
    return commands;
  }
  if (pull.mergeableState === 'behind') {
    commands.push(updateCommand(pull, issue));
    return commands;
  }
  if (!pull.autoMerge) commands.push(enableCommand(pull));
  return commands;
}

export function commandsForBackfill(
  issues: readonly IssueView[],
  pulls: readonly PullView[],
  runId: string,
  reason: 'backfill' | 'manual'
): readonly FactoryCommand[] {
  return issues.flatMap((issue) => {
    if (!admitsIssue(issue)) return [];
    if (pulls.some((pull) => claimsIssue(pull, issue.number))) return [];
    const key =
      reason === 'manual'
        ? `manual-${String(issue.number)}-${runId}`
        : `backfill-${String(issue.number)}`;
    return [
      dispatchFor(
        issue.number,
        `issue-${String(issue.number)}-${reason}-${runId}`,
        reason,
        key
      ),
    ];
  });
}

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
    return { kind: 'pull', pull: readPull(root['pull_request'], 'pull request') };
  if (name === 'check_suite') return readChecks(root, repository);
  throw new TypeError(`unexpected factory event ${name}`);
}

export async function runIssueFactory(
  event: FactoryEvent,
  github: FactoryGitHub,
  pass: FactoryPass,
  runId: string
): Promise<void> {
  const commands = await plan(event, github, pass, runId);
  for (const command of commands) await execute(command, github, pass);
}

export function interpretBranchUpdate(
  status: number,
  message: string
): BranchUpdate | undefined {
  if (status >= 200 && status < 300) return 'updated';
  if (status !== 422) return undefined;
  if (/conflict/i.test(message)) return 'conflict';
  if (/no new commits|already up[- ]to[- ]date/i.test(message)) return 'current';
  return undefined;
}

export function autoMergeFailureIsDone(message: string): boolean {
  return /already enabled|not open|already merged/i.test(message);
}

async function plan(
  event: FactoryEvent,
  github: FactoryGitHub,
  pass: FactoryPass,
  runId: string
): Promise<readonly FactoryCommand[]> {
  if (event.kind === 'issue') {
    const pulls = await github.listOpenPulls();
    return commandsForIssue(
      event.issue,
      event.action,
      event.removedLabel,
      pulls
    );
  }
  if (event.kind === 'pull') {
    const pull = await github.getPull(event.pull.number);
    return commandsForPull(pull, pass);
  }
  if (event.kind === 'checks-failed') {
    const number = factoryIssueNumber(event.headBranch);
    const failed = (CHECK_FAILURES as readonly string[]).includes(
      event.conclusion
    );
    if (!event.sameRepository || !failed || number === undefined) return [];
    const issue = await github.getIssue(number);
    const pulls = await github.listOpenPulls();
    return commandsForChecks(event, issue, pulls);
  }
  const pulls = await github.listOpenPulls();
  const maintained: FactoryCommand[] = [];
  for (const listed of pulls) {
    if (!isFactoryPull(listed)) continue;
    const pull = await github.getPull(listed.number);
    maintained.push(...commandsForPull(pull, pass));
  }
  if (pass !== 'solve') return maintained;
  const issues = await github.listOpenIssues();
  const reason = event.kind === 'maintain' ? 'manual' : 'backfill';
  return [
    ...maintained,
    ...commandsForBackfill(issues, pulls, runId, reason),
  ];
}

async function execute(
  command: FactoryCommand,
  github: FactoryGitHub,
  pass: FactoryPass
): Promise<void> {
  if (command.type === 'dispatch') {
    await github.dispatch(command);
    return;
  }
  if (command.type === 'append-close') {
    await github.setBody(command.pull, command.body);
    return;
  }
  if (command.type === 'enable-auto-merge') {
    await github.enableAutoMerge(command.nodeId);
    return;
  }
  const result = await github.updateBranch(command.pull);
  if (result === 'conflict') {
    if (pass === 'solve' && command.issue !== undefined)
      await github.dispatch(conflictAfterUpdate(command));
    return;
  }
  if (result === 'current' && !command.autoMerge)
    await github.enableAutoMerge(command.nodeId);
}

function conflictAfterUpdate(
  command: Extract<FactoryCommand, { type: 'update-branch' }>
): DispatchCommand {
  const issue = command.issue;
  if (issue === undefined) throw new TypeError('conflict dispatch needs an issue');
  return dispatchFor(
    issue,
    `conflict-${String(command.pull)}-${command.headSha}`,
    'conflict',
    `conflict-${String(issue)}`
  );
}

function admitsIssue(issue: IssueView): boolean {
  return issue.state === 'open' && !hasGateLabel(issue.labels);
}

function sameRepository(pull: PullView): boolean {
  return (
    pull.headRepository.length > 0 &&
    pull.headRepository === pull.baseRepository
  );
}

function admitDelivery(
  issue: IssueView,
  action: IssueEvent['action'],
  removedLabel: string
): string {
  const number = String(issue.number);
  if (action === 'opened') return `issue-${number}-opened`;
  if (action === 'reopened')
    return `issue-${number}-reopened-${issue.updatedAt}`;
  return `issue-${number}-unlabeled-${removedLabel}-${issue.updatedAt}`;
}

function dispatchFor(
  issue: number,
  delivery: string,
  reason: FactoryReason,
  coalesce: string
): DispatchCommand {
  return { type: 'dispatch', issue, delivery, reason, coalesce };
}

function conflictDispatch(pull: PullView, issue: number): DispatchCommand {
  return dispatchFor(
    issue,
    `conflict-${String(pull.number)}-${pull.headSha}`,
    'conflict',
    `conflict-${String(issue)}`
  );
}

function updateCommand(
  pull: PullView,
  issue: number | undefined
): FactoryCommand {
  return {
    type: 'update-branch',
    pull: pull.number,
    nodeId: pull.nodeId,
    autoMerge: pull.autoMerge,
    issue,
    headSha: pull.headSha,
  };
}

function enableCommand(pull: PullView): FactoryCommand {
  return {
    type: 'enable-auto-merge',
    pull: pull.number,
    nodeId: pull.nodeId,
  };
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
  const requests = readArray(suite['pull_requests'], 'check suite pull requests');
  const foreign = requests.some((entry) => headRepository(entry) !== repository);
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
    return value as Readonly<Record<string, unknown>>;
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
