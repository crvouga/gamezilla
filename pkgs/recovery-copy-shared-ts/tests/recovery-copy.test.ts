import { describe, expect, test } from 'bun:test';
import {
  RECOVERY_STATES,
  recoveryCopy,
  recoveryWords,
} from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recoveryCopy', () => {
  test('covers loading, empty, failure, and success', () => {
    expect(RECOVERY_STATES).toEqual(['loading', 'empty', 'failure', 'success']);
    for (const state of RECOVERY_STATES) {
      const copy = recoveryCopy(state);
      expect(copy.state).toBe(state);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.detail.length).toBeGreaterThan(0);
      expect(recoveryWords(state).includes(copy.title)).toBe(true);
      expect(recoveryWords(state).toLowerCase().includes('support')).toBe(
        false
      );
    }
  });

  test('loading says the work is still in progress', () => {
    const copy = recoveryCopy('loading');
    expect(copy.title).toBe('Loading');
    expect(copy.next).toBeNull();
    expect(recoveryWords('loading')).toBe(
      'Loading. This will only take a moment.'
    );
  });

  test('empty says there is nothing to show', () => {
    const copy = recoveryCopy('empty');
    expect(copy.title).toBe('Nothing here yet');
    expect(copy.next).toBeNull();
    expect(recoveryWords('empty')).toBe(
      'Nothing here yet. There is nothing to show.'
    );
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy('failure');
    expect(copy.next).toBe('Try again');
    const words = recoveryWords('failure');
    expect(words).toBe(
      'This did not finish. Your work is still here. Try again.'
    );
    expect(words.includes(copy.next ?? '')).toBe(true);
  });

  test('success says the work finished', () => {
    const copy = recoveryCopy('success');
    expect(copy.title).toBe('Done');
    expect(copy.next).toBeNull();
    expect(recoveryWords('success')).toBe('Done. That finished.');
  });

  test('each state uses its own title', () => {
    const titles = RECOVERY_STATES.map((state) => recoveryCopy(state).title);
    expect(new Set(titles).size).toBe(RECOVERY_STATES.length);
  });
});
