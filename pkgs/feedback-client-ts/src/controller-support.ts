import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { DebugEvent } from '@pkgs/feedback-shared-ts/types';

const MAX_KEPT_EVENTS = 300;

export function withDeadline<T>(
  work: Promise<T>,
  timers: Timers,
  ms: number,
  late: T
): Promise<T> {
  return new Promise((resolve) => {
    const handle = timers.setTimeout(() => resolve(late), ms);
    const finish = (value: T): void => {
      timers.clearTimeout(handle);
      resolve(value);
    };
    work.then(finish, () => finish(late));
  });
}

export function mergeEvents(
  kept: readonly DebugEvent[],
  fresh: readonly DebugEvent[]
): readonly DebugEvent[] {
  const first = fresh[0]?.at;
  const before = first ? kept.filter((event) => event.at < first) : kept;
  return [...before, ...fresh].slice(-MAX_KEPT_EVENTS);
}
