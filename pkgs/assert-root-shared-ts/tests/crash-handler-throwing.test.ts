import { describe, expect, it } from 'bun:test';
import { AssertCrashError } from '@pkgs/assert-root-shared-ts/assert-crash-error';
import { ThrowingCrashHandler } from '@pkgs/assert-root-shared-ts/crash-handler-throwing';

function thrownFrom(run: () => void): unknown {
  try {
    run();
  } catch (e) {
    return e;
  }
  throw new Error('expected the call to throw');
}

function requireAssertCrash(value: unknown): AssertCrashError {
  if (!(value instanceof AssertCrashError)) {
    throw new Error('expected an AssertCrashError');
  }
  return value;
}

describe('ThrowingCrashHandler', () => {
  it('matches in every runtime', () => {
    expect(new ThrowingCrashHandler().match()).toBe(true);
  });

  it('uses priority 10 (beats NodeCrashHandler at 30)', () => {
    expect(new ThrowingCrashHandler().priority).toBe(10);
  });

  it('throws AssertCrashError preserving message + context', () => {
    const handler = new ThrowingCrashHandler();
    const context = { entityType: 'foo', attribute: 'foo/bar' };
    const err = requireAssertCrash(
      thrownFrom(() => handler.crash('boom', context))
    );
    expect(err).toBeInstanceOf(AssertCrashError);
    expect(err.message).toBe('boom');
    expect(err.context).toEqual(context);
    expect(err.isAssertCrash).toBe(true);
    expect(err.name).toBe('AssertCrashError');
  });

  it('throws AssertCrashError with undefined context when omitted', () => {
    const handler = new ThrowingCrashHandler();
    const err = requireAssertCrash(thrownFrom(() => handler.crash('no ctx')));
    expect(err).toBeInstanceOf(AssertCrashError);
    expect(err.context).toBeUndefined();
  });
});
