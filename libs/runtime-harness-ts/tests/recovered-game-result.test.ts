import { expect, test } from 'bun:test';
import { dismissCancelledGameResult } from '@libs/runtime-harness-ts/recovered-game-result';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

// regression: recovered-game-result-covers-pong-navigation
test('cancellation leaves no result dialog covering space navigation', async () => {
  const presses: string[] = [];
  let phase = 'cancelled';
  const ui = {
    get: (id: string) => ({
      tap: async () => {
        presses.push(id);
        if (id === 'game-session-cancel-done') phase = 'result';
        if (id === 'game-result-close') {
          expect(phase).toBe('result');
          phase = 'closing';
        }
      },
      expect: {
        hidden: async () => {
          expect(id).toBe('game-result-close');
          expect(phase).toBe('closing');
          phase = 'space';
        },
      },
    }),
  } as unknown as Driver;
  await dismissCancelledGameResult(ui);
  expect(presses).toEqual(['game-session-cancel-done', 'game-result-close']);
  expect(phase).toBe('space');
});
