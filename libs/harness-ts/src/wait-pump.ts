// @io-wall-ok scheduling
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { WaitPump } from '@pkgs/ui-testing-root-shared-ts/wait';

type UnderlyingScheduler = Session['scheduler']['underlying'];

export const HARNESS_WAIT_STEP_MS = 500;

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 32; i += 1) await Promise.resolve();
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    const g = globalThis as typeof globalThis & {
      setImmediate?: (fn: () => void) => unknown;
    };
    if (typeof g.setImmediate === 'function') {
      g.setImmediate(resolve);
      return;
    }
    if (typeof MessageChannel !== 'undefined') {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        resolve();
      };
      port2.postMessage(null);
      return;
    }
    queueMicrotask(resolve);
  });
}

export function createSerializedRunFor(
  scheduler: UnderlyingScheduler,
  opts?: {
    readonly after?: () => Promise<void>;
  }
): (durationMs: number) => Promise<void> {
  let tail: Promise<void> = Promise.resolve();
  return (durationMs: number): Promise<void> => {
    const run = tail.then(async () => {
      const end = scheduler.clock.now() + Math.max(0, durationMs);
      await settleTick(scheduler, 0, opts?.after);
      while (scheduler.clock.now() < end) {
        const next = scheduler.nextDueAt() ?? end;
        const delta = Math.max(0, Math.min(next, end) - scheduler.clock.now());
        await settleTick(scheduler, delta, opts?.after);
      }
    });
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

async function settleTick(
  scheduler: UnderlyingScheduler,
  durationMs: number,
  after: (() => Promise<void>) | undefined
): Promise<void> {
  await scheduler.runFor(durationMs);
  await flushMicrotasks();
  await yieldEventLoop();
  await after?.();
  await yieldEventLoop();
  await flushMicrotasks();
}

export function createHarnessWaitPump(args: {
  readonly scheduler: UnderlyingScheduler;
  readonly runFor?: (durationMs: number) => Promise<void>;
}): WaitPump {
  const runFor =
    args.runFor ?? ((durationMs) => args.scheduler.runFor(durationMs));
  return async () => {
    try {
      await runFor(0);
    } catch {}
    await flushMicrotasks();

    const next = (() => {
      try {
        return args.scheduler.nextDueAt();
      } catch {
        return null;
      }
    })();
    if (next !== null) {
      const delta = Math.max(0, next - args.scheduler.clock.now());
      const step = Math.min(delta, HARNESS_WAIT_STEP_MS);
      if (step > 0) {
        try {
          await runFor(step);
        } catch {}
        await flushMicrotasks();
      }
    }

    await yieldEventLoop();
  };
}
