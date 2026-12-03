import { describe, expect, test } from 'bun:test';

import { recoveryCopy } from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recoveryCopy', () => {
  test('loading names what is still arriving', () => {
    expect(recoveryCopy('loading', { subject: 'saved games' })).toEqual({
      state: 'loading',
      title: 'Loading saved games',
      detail: 'This stays here until it finishes.',
      next: null,
    });
  });

  test('empty names what is missing', () => {
    expect(recoveryCopy('empty', { subject: 'saved games' })).toEqual({
      state: 'empty',
      title: 'No saved games yet',
      detail: 'Nothing is here to show.',
      next: null,
    });
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy('failure', {
      subject: 'saved games',
      next: 'Check your connection, then try again.',
    });
    expect(copy).toEqual({
      state: 'failure',
      title: 'Could not load saved games',
      detail: 'Check your connection, then try again.',
      next: 'Check your connection, then try again.',
    });
    expect(copy.detail).toBe(copy.next);
    expect(copy.next?.length).toBeGreaterThan(0);
  });

  test('success names what is ready', () => {
    expect(recoveryCopy('success', { subject: 'saved games' })).toEqual({
      state: 'success',
      title: 'Saved games loaded',
      detail: 'You can continue.',
      next: null,
    });
  });

  test('failure without a next step is refused', () => {
    expect(() => recoveryCopy('failure', { subject: 'saved games' })).toThrow(
      'failure copy needs a next step'
    );
    expect(() =>
      recoveryCopy('failure', { subject: 'saved games', next: '   ' })
    ).toThrow('failure copy needs a next step');
  });

  test('a blank subject is refused', () => {
    expect(() => recoveryCopy('loading', { subject: '  ' })).toThrow(
      'recovery copy needs a subject'
    );
  });
});
