import { expect, test } from 'bun:test';
import { stopActiveSpace } from '@libs/runtime-harness-ts/journey-gestures';
import { stopMultiplayerSpace } from '@libs/runtime-harness-ts/multiplayer-search-recovery';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { loadingScreen } from './loading-permission-screen';

// regression: failed-multiplayer-journey-leaves-search
test('cleanup stops a waiting search before stopping its space', async () => {
  const { ui, taps } = loadingScreen();
  let waiting = true;
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () =>
        id === 'multiplayer-stop' ? waiting : id === Handles.spaceStop,
      tap: async (options) => {
        if (id === 'multiplayer-stop') waiting = false;
        await node.tap(options);
      },
    };
  };
  await stopMultiplayerSpace(ui);
  expect(waiting).toBe(false);
  expect(taps).toEqual([
    'multiplayer-stop',
    Handles.spaceStop,
    Handles.spaceStopConfirm,
    Handles.spaceMutationDismiss,
  ]);
});

// regression: quoridor-result-blocks-space-cleanup
// regression: connect-four-result-blocks-space-cleanup
test.each([stopActiveSpace, stopMultiplayerSpace])(
  'the completed game releases the space menu after closing its result',
  async (stopSpace) => {
    const { ui, taps } = loadingScreen();
    let dialog = true;
    const get = ui.get.bind(ui);
    ui.get = (id) => ({
      ...get(id),
      isVisible: async () =>
        id === 'game-result-close'
          ? dialog
          : id === Handles.spaceStop && !dialog,
      tap: async () => {
        if (id === 'game-result-close') dialog = false;
        await get(id).tap();
      },
    });
    await stopSpace(ui);
    expect(taps).toEqual([
      'game-result-close',
      Handles.spaceStop,
      Handles.spaceStopConfirm,
      Handles.spaceMutationDismiss,
    ]);
  }
);

// regression: connect-four-result-intercepts-end-space
test('a result that covers Stop space after cleanup starts can still be dismissed', async () => {
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  let dialog = false;
  let intercepted = false;
  ui.get = (id) => ({
    ...get(id),
    isVisible: async () =>
      id === Handles.spaceStop || (id === 'game-result-close' && dialog),
    tap: async () => {
      if (id === Handles.spaceStop && !intercepted) {
        intercepted = true;
        dialog = true;
        throw new Error('Stop space is covered by the game result');
      }
      if (id === 'game-result-close') dialog = false;
      expect(dialog).toBe(false);
      await get(id).tap();
    },
  });
  await stopMultiplayerSpace(ui);
  expect(taps).toEqual([
    'game-result-close',
    Handles.spaceStop,
    Handles.spaceStopConfirm,
    Handles.spaceMutationDismiss,
  ]);
});

test('an Stop space failure with no game result keeps its original error', async () => {
  const { ui } = loadingScreen();
  const get = ui.get.bind(ui);
  const failure = new Error('Stop space is disabled');
  ui.get = (id) => ({
    ...get(id),
    isVisible: async () => id === Handles.spaceStop,
    tap: async () => {
      throw failure;
    },
  });
  await expect(stopActiveSpace(ui)).rejects.toBe(failure);
});
