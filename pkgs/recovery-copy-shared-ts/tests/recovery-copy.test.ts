import { describe, expect, test } from 'bun:test';

import {
  RECOVERY_STATES,
  recoveryCopy,
  type RecoveryState,
} from '@pkgs/recovery-copy-shared-ts/recovery-copy';

function visibleText(state: RecoveryState): string {
  const copy = recoveryCopy(state);
  return copy.state === 'failure'
    ? `${copy.title} ${copy.body} ${copy.next}`
    : `${copy.title} ${copy.body}`;
}

describe('recovery copy', () => {
  test('loading tells the person saved data is still being restored', () => {
    expect(recoveryCopy('loading')).toEqual({
      state: 'loading',
      title: 'Restoring saved data',
      body: 'This stays on this device while it finishes.',
    });
  });

  test('empty tells the person there is nothing to restore', () => {
    expect(recoveryCopy('empty')).toEqual({
      state: 'empty',
      title: 'Nothing saved to restore',
      body: 'There is no saved data on this device yet.',
    });
  });

  test('failure tells the person what they can do next', () => {
    const copy = recoveryCopy('failure');
    expect(copy.state).toBe('failure');
    expect(copy.title).toBe('Saved data could not be restored');
    expect(copy.body).toBe('What is already on this device is unchanged.');
    expect(copy.next).toBe(
      'Try again. If it still fails, go back to Spaces.'
    );
    expect(copy.next.length).toBeGreaterThan(0);
  });

  test('success tells the person saved data is restored', () => {
    expect(recoveryCopy('success')).toEqual({
      state: 'success',
      title: 'Saved data is restored',
      body: 'You can continue where you left off.',
    });
  });

  test('each state uses its own words and none sends the person to support', () => {
    const texts = RECOVERY_STATES.map(visibleText);
    expect(new Set(texts).size).toBe(RECOVERY_STATES.length);
    for (const text of texts) {
      expect(text.toLowerCase()).not.toContain('support');
    }
  });
});
