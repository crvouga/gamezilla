import { describe, expect, test } from 'bun:test';
import { recoveryCopy } from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recoveryCopy', () => {
  test('loading tells the person the work is still in progress', () => {
    expect(recoveryCopy({ state: 'loading' })).toEqual({
      state: 'loading',
      title: 'Loading',
      message: 'This is still loading.',
    });
  });

  test('empty tells the person there is nothing to show', () => {
    expect(recoveryCopy({ state: 'empty' })).toEqual({
      state: 'empty',
      title: 'Nothing here',
      message: 'There is nothing to show yet.',
    });
  });

  test('success tells the person the work finished', () => {
    expect(recoveryCopy({ state: 'success' })).toEqual({
      state: 'success',
      title: 'Done',
      message: 'That finished.',
    });
  });

  test('failure names the next step the person can take', () => {
    const copy = recoveryCopy({ state: 'failure', next: 'Try again.' });
    expect(copy.state).toBe('failure');
    expect(copy.title.length).toBeGreaterThan(0);
    expect(copy.message).toContain('Try again.');
  });

  test('failure rejects a blank next step', () => {
    expect(() => recoveryCopy({ state: 'failure', next: '   ' })).toThrow(
      'next step'
    );
  });
});
