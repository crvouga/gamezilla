// @io-wall-ok scheduling

import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { createLogger, type Logger } from '@pkgs/logger-shared-ts/logger';
import type { WaitPump } from '@pkgs/ui-testing-root-shared-ts/wait';

type UnderlyingScheduler = Session['scheduler']['underlying'];

export const HARNESS_WAIT_STEP_MS = 500;

const SETTLE_STEP_LIMIT = 1_000_000;

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 32; i += 1) await Promise.resolve();
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    const g = globalThis;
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
      await runUntilClock(scheduler, end, opts?.after);
    });
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

async function runUntilClock(
  scheduler: UnderlyingScheduler,
  end: number,
  after: (() => Promise<void>) | undefined
): Promise<void> {
  for (let step = 0; step < SETTLE_STEP_LIMIT; step++) {
    if (scheduler.clock.now() >= end) return;
    const next = scheduler.nextDueAt() ?? end;
    const delta = Math.max(0, Math.min(next, end) - scheduler.clock.now());
    await settleTick(scheduler, delta, after);
  }
  throw new Error(
    `harness clock did not reach ${String(end)} within ${String(SETTLE_STEP_LIMIT)} steps`
  );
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

async function attemptRun(
  runFor: (durationMs: number) => Promise<void>,
  durationMs: number,
  logger: Logger
): Promise<void> {
  try {
    await runFor(durationMs);
  } catch (error) {
    logger.warn('harness wait pump skipped a scheduler run', {
      durationMs,
      cause: String(error),
    });
  }
}

export function createHarnessWaitPump(args: {
  readonly scheduler: UnderlyingScheduler;
  readonly runFor?: (durationMs: number) => Promise<void>;
}): WaitPump {
  const runFor =
    args.runFor ?? ((durationMs) => args.scheduler.runFor(durationMs));
  const logger = createLogger({
    name: 'harness-wait-pump',
    now: () => args.scheduler.clock.now(),
  });
  return async () => {
    await attemptRun(runFor, 0, logger);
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
        await attemptRun(runFor, step, logger);
        await flushMicrotasks();
      }
    }

    await yieldEventLoop();
  };
}
