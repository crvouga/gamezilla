import { describe, expect, test } from 'bun:test';

import {
  RECOVERY_STATES,
  recoveryCopy,
  type RecoveryState,
} from '@pkgs/recovery-copy-shared-ts/recovery-copy';

describe('recovery copy', () => {
  test('loading tells the person the restore is in progress', () => {
    expect(recoveryCopy('loading')).toEqual({
      state: 'loading',
      title: 'Restoring your data',
      body: 'This can take a moment.',
    });
  });

  test('empty tells the person there is nothing to bring back', () => {
    expect(recoveryCopy('empty')).toEqual({
      state: 'empty',
      title: 'Nothing to restore',
      body: 'There is no saved copy to bring back.',
    });
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy('failure');
    expect(copy.state).toBe('failure');
    expect(copy.title.length).toBeGreaterThan(0);
    expect(copy.body.length).toBeGreaterThan(0);
    expect(copy.next).toBe('Check your connection, then try again.');
    expect(copy.next.toLowerCase()).toContain('try again');
  });

  test('success tells the person the restore finished', () => {
    expect(recoveryCopy('success')).toEqual({
      state: 'success',
      title: 'Your data is back',
      body: 'You can keep going.',
    });
  });

  test('each state has its own title and body', () => {
    const titles = new Set<string>();
    const bodies = new Set<string>();
    for (const state of RECOVERY_STATES) {
      const copy = recoveryCopy(state);
      expect(copy.state).toBe(state);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.body.length).toBeGreaterThan(0);
      titles.add(copy.title);
      bodies.add(copy.body);
    }
    expect(titles.size).toBe(RECOVERY_STATES.length);
    expect(bodies.size).toBe(RECOVERY_STATES.length);
    expect(statesCovered()).toEqual([...RECOVERY_STATES]);
  });
});

function statesCovered(): RecoveryState[] {
  return RECOVERY_STATES.map((state) => recoveryCopy(state).state);
}
