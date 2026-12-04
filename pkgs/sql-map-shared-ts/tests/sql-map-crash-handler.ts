import { afterAll, beforeAll } from 'bun:test';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';

function registerThrowingCrashHandlerForTests(): () => void {
  return assert.registerCrashHandler({
    priority: 5,
    match: () => true,
    crash(message, context) {
      const err = new Error(message);
      Object.assign(err, { context });
      throw err;
    },
  });
}

export function useThrowingCrashHandlerForTests(): void {
  let disposeCrash: (() => void) | undefined;
  beforeAll(() => {
    disposeCrash = registerThrowingCrashHandlerForTests();
  });
  afterAll(() => {
    disposeCrash?.();
  });
}
