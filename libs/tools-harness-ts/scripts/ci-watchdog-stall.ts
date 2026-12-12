import {
  type Breach,
  epochSeconds,
  type JobSnapshot,
  type RunSnapshot,
  runFile,
} from './ci-watchdog';

export function isRunnerStall(
  breach: Breach,
  jobs: readonly JobSnapshot[],
  nowSeconds: number
): boolean {
  return (
    jobs.every((job) => job.steps.length === 0) &&
    jobs.some(
      (job) =>
        job.status === 'in_progress' &&
        job.startedAt !== null &&
        (nowSeconds - epochSeconds(job.startedAt)) * 2 >= breach.elapsedSeconds
    )
  );
}

export function isQueuedBehind(run: RunSnapshot, holder: RunSnapshot): boolean {
  return (
    run.status === 'pending' &&
    run.id !== holder.id &&
    runFile(run) === runFile(holder) &&
    run.displayTitle === holder.displayTitle
  );
}
