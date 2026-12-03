import { describe, expect, test } from 'bun:test';

import {
  recoveryCopy,
  type RecoveryCopy,
  type RecoveryPhase,
} from '@pkgs/recovery-copy-shared-ts/recovery-copy';

const SUBJECT = 'your games';

function words(copy: RecoveryCopy): string {
  return [copy.title, copy.detail, copy.next ?? ''].join(' ');
}

function copyFor(phase: RecoveryPhase): RecoveryCopy {
  return recoveryCopy({ phase, subject: SUBJECT });
}

describe('recovery copy', () => {
  test('loading tells the person to wait', () => {
    const copy = copyFor('loading');
    expect(copy.phase).toBe('loading');
    expect(copy.title).toBe('Loading your games');
    expect(copy.detail.length).toBeGreaterThan(0);
    expect(copy.next).toBeNull();
    expect(words(copy).toLowerCase()).toContain('loading');
  });

  test('empty says there is nothing to show', () => {
    const copy = copyFor('empty');
    expect(copy.phase).toBe('empty');
    expect(copy.title).toBe('Nothing saved for your games');
    expect(copy.detail.length).toBeGreaterThan(0);
    expect(copy.next).toBeNull();
    expect(words(copy).toLowerCase()).toContain('nothing saved');
  });

  test('failure tells the person what they can do next', () => {
    const copy = copyFor('failure');
    expect(copy.phase).toBe('failure');
    expect(copy.title).toContain('your games');
    expect(copy.next).toBe('Try again');
    expect(words(copy)).toContain('Try again');
    expect(copy.detail.toLowerCase()).toContain('try again');
  });

  test('success says the subject is ready', () => {
    const copy = copyFor('success');
    expect(copy.phase).toBe('success');
    expect(copy.title).toBe('Recovered your games');
    expect(copy.detail.length).toBeGreaterThan(0);
    expect(copy.next).toBeNull();
    expect(words(copy).toLowerCase()).toContain('recovered');
  });

  test('trims the subject and rejects a blank one', () => {
    expect(recoveryCopy({ phase: 'success', subject: '  puzzles  ' }).title).toBe(
      'Recovered puzzles'
    );
    expect(() => recoveryCopy({ phase: 'failure', subject: '   ' })).toThrow(
      'recovery copy needs a subject'
    );
  });
});
