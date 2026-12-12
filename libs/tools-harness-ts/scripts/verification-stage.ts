import { isBlockingCiTask } from './ci-stage';
import { PR_TASK_SECONDS } from './pr-selection';
import { toolchainsFor } from './task-toolchains';
import { browserTask, solverTask } from './verify-browser-tasks';

export const RELEASE_INTEGRITY_TASKS: readonly string[] = [
  '@libs/tools-harness-ts#verify:secrets',
  '@libs/runtime-server-ts#verify:schema-evolution',
];

const RELEASE_INTEGRITY = new Set(RELEASE_INTEGRITY_TASKS);
export type VerificationStage = 'pr' | 'release' | 'nightly';

export function verificationStage(
  taskId: string,
  input: {
    readonly prTasks: readonly string[];
    readonly costs: Readonly<Record<string, number>>;
  }
): VerificationStage {
  if (RELEASE_INTEGRITY.has(taskId)) return 'release';
  if (!isBlockingCiTask(taskId, input.prTasks)) return 'nightly';
  if (
    browserTask(taskId) ||
    solverTask(taskId) ||
    toolchainsFor([taskId]).length > 0
  )
    return 'nightly';
  const seconds = input.costs[taskId] ?? 0;
  return seconds > PR_TASK_SECONDS ? 'nightly' : 'pr';
}

export function catalogStageViolations(input: {
  readonly tasks: readonly string[];
  readonly prTasks: readonly string[];
  readonly costs: Readonly<Record<string, number>>;
}): readonly string[] {
  const problems: string[] = [];
  for (const taskId of input.tasks) {
    const stage = verificationStage(taskId, input);
    if (stage !== 'pr' && stage !== 'release' && stage !== 'nightly')
      problems.push(`${taskId} has no verification stage`);
  }
  return problems;
}
