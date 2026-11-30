import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { startSpan } from '@pkgs/observability-root-shared-ts/span';

export const STALL_PROBE_MS = 100;
export const STALL_THRESHOLD_MS = 100;

type StallTimers = {
  readonly setInterval: (fn: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
};

type VisibilitySource = {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
};

export function installMainThreadStallWatch(args: {
  readonly now: () => number;
  readonly timers: StallTimers;
  readonly document: VisibilitySource;
}): () => void {
  let handle: unknown = null;
  let expectedAt = 0;
  const probe = (): void => {
    const at = args.now();
    if (at - expectedAt >= STALL_THRESHOLD_MS) recordStall(expectedAt, at);
    expectedAt = at + STALL_PROBE_MS;
  };
  const stop = (): void => {
    if (handle === null) return;
    args.timers.clearInterval(handle);
    handle = null;
  };
  const start = (): void => {
    if (handle !== null) return;
    expectedAt = args.now() + STALL_PROBE_MS;
    handle = args.timers.setInterval(probe, STALL_PROBE_MS);
  };
  const follow = (): void => {
    if (args.document.visibilityState === 'visible') start();
    else stop();
  };
  args.document.addEventListener('visibilitychange', follow);
  follow();
  return () => {
    args.document.removeEventListener('visibilitychange', follow);
    stop();
  };
}

function recordStall(startMs: number, endMs: number): void {
  const span = startSpan(
    'main_thread.stall',
    { [ATTR.APP_MAIN_THREAD_STALL_MS]: Math.round(endMs - startMs) },
    { startTime: startMs }
  );
  span.end(endMs);
}
