import { expect, test } from 'bun:test';
import {
  retirePreviousMultiplayer,
  stopMultiplayerSpace,
} from '@libs/runtime-harness-ts/multiplayer-search-recovery';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  type AbortView,
  abortRefusedVisible,
  loadingScreen,
  matchedDuringStop,
} from './loading-permission-screen';

// regression: pong-rematch-finishes-during-cleanup
test('an ongoing rematch can reach its score target as cleanup opens commands', async () => {
  const { ui } = loadingScreen(true);
  const get = ui.get.bind(ui);
  let outcome = 'ongoing';
  ui.get = (id) => ({
    ...get(id),
    attribute: async () => outcome,
    tap: async () => {
      expect(id).toBe('multiplayer-open-commands');
      outcome = 'black';
      throw new Error('the element is gone');
    },
  });
  await retirePreviousMultiplayer(ui);
  expect(outcome).toBe('black');
});

// regression: pong-rematch-abort-refused-after-play-began
test('cleanup resigns a game whose Abort was refused because play began', async () => {
  const taps: string[] = [];
  const view: AbortView = {
    started: false,
    commands: false,
    outcome: 'ongoing',
  };
  let dialog: string | null = null;
  const { ui } = loadingScreen(true);
  const get = ui.get.bind(ui);
  ui.get = (id) => ({
    ...get(id),
    attribute: async () => view.outcome,
    isVisible: async () => abortRefusedVisible(id, view),
    expect: {
      ...get(id).expect,
      visible: async () => {
        if (!(id === 'multiplayer-abort' && view.commands && !view.started))
          throw new Error(`${id} is not visible`);
      },
    },
    wait: async () => {},
    tap: async () => {
      taps.push(id);
      if (id === 'multiplayer-open-commands') view.commands = true;
      if (id === 'multiplayer-abort' || id === 'multiplayer-resign')
        dialog = id;
      if (id === 'multiplayer-cancel') dialog = null;
      if (id === 'multiplayer-confirm') {
        view.started = true;
        if (dialog === 'multiplayer-resign') view.outcome = 'white';
      }
    },
  });
  await retirePreviousMultiplayer(ui);
  expect(view.outcome).toBe('white');
  expect(taps).toEqual([
    'multiplayer-open-commands',
    'multiplayer-abort',
    'multiplayer-confirm',
    'multiplayer-cancel',
    'multiplayer-resign',
    'multiplayer-confirm',
    'multiplayer-dismiss',
  ]);
});

// regression: multiplayer-cleanup-search-matches-before-stop
test('cleanup retires the match that replaces a search before Stop receives its tap', async () => {
  const { ui, taps } = await matchedDuringStop(false, true);
  await retirePreviousMultiplayer(ui);
  expect(taps).toEqual([]);
});

test.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])(
  'search transition ongoing=%s matched=%s preserves cleanup failures',
  async (ongoing, matched) => {
    const { ui, taps } = await matchedDuringStop(ongoing, matched);
    if (!matched) {
      await expect(retirePreviousMultiplayer(ui)).rejects.toThrow(
        'search control disappeared'
      );
      return;
    }
    await retirePreviousMultiplayer(ui);
    expect(taps).toEqual(
      ongoing
        ? [
            'multiplayer-open-commands',
            'multiplayer-abort',
            'multiplayer-confirm',
            'multiplayer-dismiss',
          ]
        : []
    );
  }
);

// regression: multiplayer-cleanup-waits-for-new-search
test('retiring a rematch stops its space without waiting for another search to become available', async () => {
  const { ui, taps } = loadingScreen(true);
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => id === Handles.spaceStop || node.isVisible(),
      expect: {
        ...node.expect,
        visible: async (options) => {
          if (id === 'multiplayer-find')
            throw new Error('Finish your matched game first');
          await node.expect.visible(options);
        },
      },
    };
  };
  await stopMultiplayerSpace(ui);
  expect(taps).toContain('multiplayer-abort');
  expect(taps).toContain(Handles.spaceStopConfirm);
  expect(taps).not.toContain('multiplayer-open-find');
});

// regression: multiplayer-finishes-before-abort-confirmation
test.each(['black', 'ongoing', null])(
  'cleanup handles a refused abort with outcome %s',
  async (outcome) => {
    const { ui, taps } = loadingScreen(true);
    const get = ui.get.bind(ui);
    let confirmed = false;
    ui.get = (id) => {
      const node = get(id);
      return {
        ...node,
        attribute: async () => (confirmed ? outcome : 'ongoing'),
        isVisible: async () =>
          id === 'multiplayer-dismiss' ? false : node.isVisible(),
        wait: async () => {},
        tap: async () => {
          if (id === 'multiplayer-confirm') confirmed = true;
          if (id === 'multiplayer-dismiss')
            throw new Error('abort refused: game finished');
          await node.tap();
        },
      };
    };
    if (outcome === 'black') {
      await retirePreviousMultiplayer(ui);
      expect(taps.at(-1)).toBe('multiplayer-cancel');
    } else {
      await expect(retirePreviousMultiplayer(ui)).rejects.toThrow(
        'retirement was refused'
      );
      expect(taps).toEqual([
        'multiplayer-open-commands',
        'multiplayer-abort',
        'multiplayer-confirm',
        'multiplayer-cancel',
        'multiplayer-open-commands',
        'multiplayer-resign',
        'multiplayer-confirm',
      ]);
    }
  }
);

// regression: multiplayer-retirement-pending-cancel
test('cleanup waits for an outcome while pending confirmation still shows Cancel', async () => {
  const { ui, taps } = loadingScreen(true);
  const get = ui.get.bind(ui);
  let settled = false;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () =>
        id === 'multiplayer-dismiss' ? settled : node.isVisible(),
      attribute: async () => (settled ? 'aborted' : 'ongoing'),
      wait: async (_state, options) => {
        if (options?.visibleOr?.includes('multiplayer-cancel')) return;
        settled = true;
      },
    };
  };
  await retirePreviousMultiplayer(ui);
  expect(taps.at(-1)).toBe('multiplayer-dismiss');
});
