import { join } from 'node:path';
import {
  type Guard,
  isBoolean,
  isSafeInteger,
  isString,
  objectOf,
  optional,
} from './checked-shape';
import type { Claim, ClaimKind } from './factory-claim-records';
import type { HeldClaim } from './factory-claims';
import type { FactoryDeps } from './factory-context';
import { failed, type Outcome } from './factory-outcome';
import type { WorkerProvenance } from './factory-provenance';

export type TaskState = {
  readonly kind: ClaimKind;
  readonly target: number;
  readonly issue?: number;
  readonly branch: string;
  readonly base: string;
  readonly round: number;
  readonly worktreePath: string;
  readonly allowGovernance: boolean;
  readonly provenance?: WorkerProvenance;
  readonly held: HeldClaim;
  readonly finished: boolean;
};

const isClaimShape: Guard<Claim> = (value): value is Claim =>
  objectOf({
    worker: isString,
    kind: isString,
    target: isSafeInteger,
    claim: isString,
    branch: isString,
    expires_at: isString,
    status: isString,
  })(value) && ['issue', 'repair', 'goal'].includes(value.kind);

const isTaskShape = objectOf({
  kind: isString,
  target: isSafeInteger,
  issue: optional(isSafeInteger),
  branch: isString,
  base: isString,
  round: isSafeInteger,
  worktreePath: isString,
  allowGovernance: isBoolean,
  provenance: optional(
    objectOf({
      platform: isString,
      cli: isString,
      model: isString,
      vendor: isString,
    })
  ),
  held: objectOf({ claim: isClaimShape, commentId: isSafeInteger }),
  finished: isBoolean,
});

const isTaskState: Guard<TaskState> = (value): value is TaskState =>
  isTaskShape(value) && ['issue', 'repair', 'goal'].includes(value.kind);

const TASK_FILE = 'factory-task.json';

export async function writeTask(
  deps: FactoryDeps,
  task: TaskState
): Promise<void> {
  const dir = await deps.git.gitDir(task.worktreePath);
  deps.files.write(join(dir, TASK_FILE), `${JSON.stringify(task, null, 2)}\n`);
}

async function readTask(deps: FactoryDeps): Promise<TaskState | undefined> {
  const dir = await deps.git.gitDir(deps.cwd);
  const text = deps.files.read(join(dir, TASK_FILE));
  if (text === undefined) return undefined;
  const parsed: unknown = JSON.parse(text);
  return isTaskState(parsed) ? parsed : undefined;
}

export async function currentTask(
  deps: FactoryDeps
): Promise<TaskState | Outcome> {
  const task = await readTask(deps);
  if (task === undefined)
    return failed(
      'no factory task here: run this inside the worktree `next` created'
    );
  if (task.finished)
    return failed(`the task for #${String(task.target)} is already finished`);
  return task;
}

export function isOutcome(value: TaskState | Outcome): value is Outcome {
  return 'code' in value;
}
