import type { AssistantClock } from '@pkgs/assistant-shared-ts/clock';

export function createTestClock(now: () => number): AssistantClock {
  return {
    now,
    setTimeout(fn, _ms) {
      fn();
      return { cancel() {} };
    },
  };
}
