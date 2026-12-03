import { describe, expect, test } from 'bun:test';
import {
  RECOVERY_COPY_STATES,
  isRecoveryCopyState,
  recoveryCopy,
} from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recoveryCopy', () => {
  test('loading tells the person to wait', () => {
    expect(recoveryCopy('loading')).toEqual({
      state: 'loading',
      heading: 'Loading',
      message: 'This is still loading.',
      nextStep: null,
    });
  });

  test('empty tells the person there is nothing to show', () => {
    expect(recoveryCopy('empty')).toEqual({
      state: 'empty',
      heading: 'Nothing here',
      message: 'There is nothing to show yet.',
      nextStep: null,
    });
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy('failure');
    expect(copy.heading).toBe('This did not load');
    expect(copy.message).toBe('This could not be loaded.');
    expect(copy.nextStep).toBe('Try again.');
  });

  test('success tells the person the load finished', () => {
    expect(recoveryCopy('success')).toEqual({
      state: 'success',
      heading: 'Ready',
      message: 'This loaded.',
      nextStep: null,
    });
  });

  test('only failure offers a next step', () => {
    for (const state of RECOVERY_COPY_STATES) {
      const nextStep = recoveryCopy(state).nextStep;
      expect(nextStep !== null).toBe(state === 'failure');
    }
  });

  test('rejects a word that is not a recovery state', () => {
    expect(() => recoveryCopy('idle')).toThrow(
      'recovery copy state is not loading, empty, failure, or success'
    );
  });

  test('each state has its own heading and message', () => {
    const headings = new Set(
      RECOVERY_COPY_STATES.map((state) => recoveryCopy(state).heading)
    );
    const messages = new Set(
      RECOVERY_COPY_STATES.map((state) => recoveryCopy(state).message)
    );
    expect(headings.size).toBe(RECOVERY_COPY_STATES.length);
    expect(messages.size).toBe(RECOVERY_COPY_STATES.length);
  });
});

describe('isRecoveryCopyState', () => {
  test('accepts each recovery state', () => {
    for (const state of RECOVERY_COPY_STATES) {
      expect(isRecoveryCopyState(state)).toBe(true);
    }
  });

  test('rejects a word that is not a recovery state', () => {
    expect(isRecoveryCopyState('idle')).toBe(false);
  });
});
