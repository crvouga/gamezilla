import { expect, test } from 'bun:test';
import { dismissCancelledGameResult } from '@libs/runtime-harness-ts/recovered-game-result';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const unused = (): never => {
  throw new Error('Unexpected driver operation');
};

// regression: recovered-game-result-covers-pong-navigation
test('cancellation leaves no result dialog covering space navigation', async () => {
  const presses: string[] = [];
  let phase = 'cancelled';
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      text: unused,
      isVisible: unused,
      wait: unused,
      tap: async () => {
        presses.push(id);
        if (id === 'game-session-cancel-done') phase = 'result';
        if (id === 'game-result-close') {
          expect(phase).toBe('result');
          phase = 'closing';
        }
      },
      expect: {
        visible: unused,
        text: unused,
        hidden: async () => {
          expect(id).toBe('game-result-close');
          expect(phase).toBe('closing');
          phase = 'space';
        },
      },
    }),
  };
  await dismissCancelledGameResult(ui);
  expect(presses).toEqual(['game-session-cancel-done', 'game-result-close']);
  expect(phase).toBe('space');
});
