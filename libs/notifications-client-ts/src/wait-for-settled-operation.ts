import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { OperationWatch } from '@pkgs/sync-engine-snapshots-client-ts/operation-observer';

export const NOTIFICATION_ACTION_WAIT_MS = 30_000;

export class OperationDidNotSettle extends Error {
  constructor() {
    super('The notification action did not settle in time.');
    this.name = 'OperationDidNotSettle';
  }
}

function isSettled(outcome: OperationOutcome<unknown>): boolean {
  return (
    outcome.phase !== 'queued' &&
    outcome.phase !== 'accepted' &&
    outcome.phase !== 'retrying'
  );
}

export function waitForSettledOperation<R>(
  watch: OperationWatch<R>,
  timers: Timers,
  waitMs: number = NOTIFICATION_ACTION_WAIT_MS
): Promise<OperationOutcome<R>> {
  return new Promise((resolve, reject) => {
    let stop: () => void = () => undefined;
    const timer = timers.setTimeout(() => {
      stop();
      reject(new OperationDidNotSettle());
    }, waitMs);
    const check = (): void => {
      const outcome = watch.getSnapshot();
      if (outcome === null || outcome === undefined || !isSettled(outcome))
        return;
      timers.clearTimeout(timer);
      stop();
      resolve(outcome);
    };
    stop = watch.subscribe(check);
    check();
  });
}
