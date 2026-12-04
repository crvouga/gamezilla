import { expect, test } from 'bun:test';
import { tapRandomFleetIfPressable } from '@libs/battleship-harness-ts/battleship-actions';

// regression: battleship-random-fleet-disabled-tap
test('asking for a random fleet while ready leaves the disabled control unpressed', async () => {
  const random = {
    isVisible: async () => true,
    attribute: async (name: string) => (name === 'disabled' ? '' : null),
    tap: async () => {
      throw new Error(
        'game-session-setup-random tap: native click never delivered a press'
      );
    },
  };
  await expect(
    tapRandomFleetIfPressable(random, async () => {})
  ).resolves.toBeUndefined();
});
