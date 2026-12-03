import { describe, expect, test } from 'bun:test';

import { recoveryCopy } from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recoveryCopy', () => {
  test('loading names the subject and offers no action', () => {
    expect(
      recoveryCopy({ state: 'loading', subject: 'saved games' })
    ).toEqual({
      state: 'loading',
      title: 'Loading saved games',
      body: 'Still working on saved games.',
      action: null,
    });
  });

  test('empty names the subject and uses a next step when one is given', () => {
    expect(
      recoveryCopy({
        state: 'empty',
        subject: 'saved games',
        next: 'Start a new game',
      })
    ).toEqual({
      state: 'empty',
      title: 'No saved games yet',
      body: 'Start a new game.',
      action: 'Start a new game',
    });
  });

  test('empty without a next step still explains the blank screen', () => {
    const copy = recoveryCopy({ state: 'empty', subject: 'saved games' });
    expect(copy.title).toBe('No saved games yet');
    expect(copy.body).toBe('There are no saved games to show.');
    expect(copy.action).toBeNull();
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy({
      state: 'failure',
      subject: 'saved games',
      next: 'Try again',
    });
    expect(copy).toEqual({
      state: 'failure',
      title: 'Could not load saved games',
      body: 'Try again.',
      action: 'Try again',
    });
    expect(copy.body).toContain(copy.action);
  });

  test('failure keeps a next step that is already a sentence', () => {
    const copy = recoveryCopy({
      state: 'failure',
      subject: 'saved games',
      next: 'Check your connection.',
    });
    expect(copy.body).toBe('Check your connection.');
    expect(copy.action).toBe('Check your connection.');
  });

  test('failure without a next step is rejected', () => {
    expect(() =>
      recoveryCopy({ state: 'failure', subject: 'saved games' })
    ).toThrow('failure copy must say what the person can do next');
    expect(() =>
      recoveryCopy({ state: 'failure', subject: 'saved games', next: '   ' })
    ).toThrow('failure copy must say what the person can do next');
  });

  test('success names the subject and an optional next step', () => {
    expect(
      recoveryCopy({
        state: 'success',
        subject: 'saved games',
        next: 'Open the latest one',
      })
    ).toEqual({
      state: 'success',
      title: 'All set',
      body: 'Open the latest one.',
      action: 'Open the latest one',
    });
    expect(recoveryCopy({ state: 'success', subject: 'saved games' })).toEqual(
      {
        state: 'success',
        title: 'All set',
        body: 'saved games is ready.',
        action: null,
      }
    );
  });

  test('rejects a blank subject', () => {
    expect(() =>
      recoveryCopy({ state: 'loading', subject: '  ' })
    ).toThrow('recovery subject must be non-empty');
  });
});
