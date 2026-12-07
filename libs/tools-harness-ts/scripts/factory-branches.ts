import type { FactoryPull } from './factory-github';

export function issueBranch(number: number): string {
  return `factory/issue-${String(number)}`;
}

export function repairLockBranch(pull: number, round: number): string {
  return `factory-lock/pr-${String(pull)}-r${String(round)}`;
}

export function escalationLockBranch(pull: number): string {
  return `factory-lock/pr-${String(pull)}-escalate`;
}

export function goalLockBranch(goal: number): string {
  return `factory-lock/goal-${String(goal)}`;
}

const LOCK_TARGET =
  /^(?:factory\/issue-(\d+)|factory-lock\/pr-(\d+)-(?:r\d+|escalate)|factory-lock\/goal-(\d+))$/;

export function lockTarget(branch: string): number | undefined {
  const match = LOCK_TARGET.exec(branch);
  const found = match?.[1] ?? match?.[2] ?? match?.[3];
  return found === undefined ? undefined : Number(found);
}

export function linkedIssue(pull: FactoryPull): number | undefined {
  const fromBranch = /^factory\/issue-(\d+)$/.exec(pull.headRef)?.[1];
  const fromBody = /\b(?:fixes|closes|resolves) #(\d+)/i.exec(pull.body)?.[1];
  const found = fromBranch ?? fromBody;
  return found === undefined ? undefined : Number(found);
}
