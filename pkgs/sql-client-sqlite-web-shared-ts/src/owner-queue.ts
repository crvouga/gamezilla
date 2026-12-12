export type OwnerLane = 'read' | 'transaction';

export type RunExclusive = <T>(
  fn: () => Promise<T>,
  lane?: OwnerLane
) => Promise<T>;

export const MAX_READ_OVERTAKES = 4;

type Job = {
  readonly lane: OwnerLane | undefined;
  overtaken: number;
  readonly run: () => Promise<void>;
};

function enqueue(waiting: Job[], job: Job): void {
  let at = waiting.length;
  if (job.lane === 'transaction') {
    for (const ahead of waiting.toReversed()) {
      if (ahead.lane !== 'read' || ahead.overtaken >= MAX_READ_OVERTAKES) break;
      ahead.overtaken += 1;
      at -= 1;
    }
  }
  waiting.splice(at, 0, job);
}

export function createOwnerQueue(): RunExclusive {
  const waiting: Job[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  const runHead = (): Promise<void> | undefined => waiting.shift()?.run();
  return <T>(fn: () => Promise<T>, lane?: OwnerLane): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      enqueue(waiting, {
        lane,
        overtaken: 0,
        run: () => Promise.resolve().then(fn).then(resolve, reject),
      });
      tail = tail.then(runHead);
    });
}
