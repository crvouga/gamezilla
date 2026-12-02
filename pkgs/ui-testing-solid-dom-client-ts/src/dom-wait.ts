import type { Clock } from '@pkgs/clock-shared-ts/types';
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';

export type WaitPump = () => void | Promise<void>;

export const DEFAULT_WAIT_TIMEOUT_MS = 5_000;

const STALLED_PUMP_LIMIT = 10_000;

const MAX_WAIT_PUMPS = 1_000_000;

export type WaitForDomOptions = {
  readonly target: Node;
  readonly clock: Clock;
  readonly pump: WaitPump;
  readonly timeoutMs: number;
  readonly description: string;
};

export const microtaskPump: WaitPump = async () => {
  await Promise.resolve();
};

type MutationTracker = {
  readonly takeMutated: () => boolean;
  readonly disconnect: () => void;
};

function observeMutations(target: Node): MutationTracker {
  let mutated = false;
  const observer = new MutationObserver(() => {
    mutated = true;
  });
  observer.observe(target, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  return {
    takeMutated: () => {
      const value = mutated;
      mutated = false;
      return value;
    },
    disconnect: () => observer.disconnect(),
  };
}

async function pumpUntilSettled(
  check: () => boolean,
  options: WaitForDomOptions,
  deadline: number,
  tracker: MutationTracker
): Promise<void> {
  const { clock, pump, timeoutMs, description } = options;
  let stalled = 0;
  for (let pumps = 0; pumps < MAX_WAIT_PUMPS; pumps++) {
    const before = clock.now();
    await pump();
    await Promise.resolve();
    const mutated = tracker.takeMutated();
    if (check()) return;
    const now = clock.now();
    if (now >= deadline) {
      throw new TimeoutError(
        `Timed out after ${timeoutMs}ms waiting for ${description}`,
        timeoutMs
      );
    }
    stalled = mutated || now !== before ? 0 : stalled + 1;
    if (stalled >= STALLED_PUMP_LIMIT) {
      throw new TimeoutError(
        `Timed out after ${timeoutMs}ms waiting for ${description} — no DOM mutation or clock progress across ${STALLED_PUMP_LIMIT} pumps`,
        timeoutMs
      );
    }
  }
  throw new TimeoutError(
    `Timed out after ${timeoutMs}ms waiting for ${description} — pump budget of ${MAX_WAIT_PUMPS} exhausted`,
    timeoutMs
  );
}

export async function waitForDom(
  check: () => boolean,
  options: WaitForDomOptions
): Promise<void> {
  if (check()) return;
  const deadline = options.clock.now() + options.timeoutMs;
  const tracker = observeMutations(options.target);
  try {
    await pumpUntilSettled(check, options, deadline, tracker);
  } finally {
    tracker.disconnect();
  }
}
