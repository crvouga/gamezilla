import {
  type ChecksEvent,
  type FactoryEvent,
  type FactoryPass,
  type FactoryReason,
  hasHoldLabel,
  type IssueEvent,
  type IssueView,
  isFailureConclusion,
  isGateLabel,
  type PullView,
} from './issue-factory-parsers';
import {
  admitsIssue,
  bodyWithClose,
  claimsIssue,
  closesIssue,
  factoryIssueNumber,
  isFactoryPull,
  sameRepository,
} from './issue-factory-rules';

export type {
  ChecksEvent,
  FactoryEvent,
  FactoryPass,
  FactoryReason,
  IssueEvent,
  IssueView,
  PullView,
} from './issue-factory-parsers';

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

export function commandsForIssue(
  issue: IssueView,
  action: IssueEvent['action'],
  removedLabel: string,
  pulls: readonly PullView[]
): readonly FactoryCommand[] {
  if (action === 'unlabeled' && !isGateLabel(removedLabel)) return [];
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
  if (!event.sameRepository || !isFailureConclusion(event.conclusion))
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

function mergeableCommand(
  pull: PullView,
  pass: FactoryPass,
  issue: number | undefined
): FactoryCommand | undefined {
  if (pull.mergeableState === 'dirty')
    return pass === 'solve' && issue !== undefined
      ? conflictDispatch(pull, issue)
      : undefined;
  if (pull.mergeableState === 'behind') return updateCommand(pull, issue);
  return pull.autoMerge ? undefined : enableCommand(pull);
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
  const next = mergeableCommand(pull, pass, issue);
  if (next !== undefined) commands.push(next);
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
  if (/no new commits|already up[- ]to[- ]date/i.test(message))
    return 'current';
  return undefined;
}

export function autoMergeFailureIsDone(message: string): boolean {
  return /already enabled|not open|already merged/i.test(message);
}

async function planChecks(
  event: ChecksEvent,
  github: FactoryGitHub
): Promise<readonly FactoryCommand[]> {
  const number = factoryIssueNumber(event.headBranch);
  if (
    !event.sameRepository ||
    !isFailureConclusion(event.conclusion) ||
    number === undefined
  )
    return [];
  const issue = await github.getIssue(number);
  const pulls = await github.listOpenPulls();
  return commandsForChecks(event, issue, pulls);
}

async function planSweep(
  kind: 'push' | 'maintain',
  github: FactoryGitHub,
  pass: FactoryPass,
  runId: string
): Promise<readonly FactoryCommand[]> {
  const pulls = await github.listOpenPulls();
  const maintained: FactoryCommand[] = [];
  for (const listed of pulls) {
    if (!isFactoryPull(listed)) continue;
    const pull = await github.getPull(listed.number);
    maintained.push(...commandsForPull(pull, pass));
  }
  if (pass !== 'solve') return maintained;
  const issues = await github.listOpenIssues();
  const reason = kind === 'maintain' ? 'manual' : 'backfill';
  return [...maintained, ...commandsForBackfill(issues, pulls, runId, reason)];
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
  if (event.kind === 'checks-failed') return planChecks(event, github);
  return planSweep(event.kind, github, pass, runId);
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
  if (issue === undefined)
    throw new TypeError('conflict dispatch needs an issue');
  return dispatchFor(
    issue,
    `conflict-${String(command.pull)}-${command.headSha}`,
    'conflict',
    `conflict-${String(issue)}`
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
