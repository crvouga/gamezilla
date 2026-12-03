import { describe, expect, test } from 'bun:test';

import { pickRecoveryCopy } from '@pkgs/recovery-copy-shared-ts/copy';

describe('pickRecoveryCopy', () => {
  test('loading tells the person the restore is still running', () => {
    expect(pickRecoveryCopy({ state: 'loading' })).toEqual({
      state: 'loading',
      title: 'Restoring your data',
      body: 'This can take a moment.',
    });
  });

  test('empty tells the person there is no recovery copy yet', () => {
    expect(pickRecoveryCopy({ state: 'empty' })).toEqual({
      state: 'empty',
      title: 'Nothing to restore',
      body: 'A saved recovery copy will show up here.',
    });
  });

  test('success tells the person the restore finished', () => {
    expect(pickRecoveryCopy({ state: 'success' })).toEqual({
      state: 'success',
      title: 'Your data is restored',
      body: 'You can keep playing.',
    });
  });

  test('failure tells the person what they can do next', () => {
    const copy = pickRecoveryCopy({
      state: 'failure',
      next: 'Choose another recovery copy.',
    });
    expect(copy.state).toBe('failure');
    expect(copy.title).toBe('Restore did not finish');
    expect(copy.body).toContain('Choose another recovery copy.');
  });

  test('failure rejects a blank next step', () => {
    expect(() => pickRecoveryCopy({ state: 'failure', next: '   ' })).toThrow(
      /what the person can do next/
    );
  });
});
