import { expect, test } from 'bun:test';
import {
  establishMultiplayerSearch,
  openMultiplayerJourney,
  startMultiplayerSearch,
} from '@libs/runtime-harness-ts/multiplayer-journey';
import { openMultiplayerFind } from '@libs/runtime-harness-ts/multiplayer-time-control-gesture';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { loadingScreen } from './loading-permission-screen';

test('a loading permission surface does not count as a completed search', async () => {
  // regression: multiplayer-search-transient-denial
  const { ui, taps } = loadingScreen();
  await startMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

test('a chess journey leaves Connect Four choices before finding an opponent', async () => {
  // regression: chess-journey-inherits-other-game-choice
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  let choices = true;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => {
        if (id === 'game-choice-multiplayer' || id === Handles.navBack)
          return choices;
        if (id === 'game-menu-chess') return !choices;
        return node.isVisible();
      },
      tap: async () => {
        taps.push(id);
        if (id === Handles.navBack) choices = false;
        if (id === 'game-menu-chess') choices = true;
      },
    };
  };
  await openMultiplayerJourney(ui);
  expect(taps).toEqual([
    Handles.navBack,
    'game-menu-chess',
    'game-choice-multiplayer',
  ]);
});

// regression: live-multiplayer-leftover-game
test('a monitor left in an unfinished game retires it before finding a new opponent', async () => {
  const { ui, taps } = loadingScreen(true);
  await startMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-commands',
    'multiplayer-abort',
    'multiplayer-confirm',
    'multiplayer-dismiss',
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

// regression: multiplayer-given-search-not-landed
test('a pre-existing search waits for its accepted waiting row before the next person searches', async () => {
  const { ui, taps } = loadingScreen();
  await establishMultiplayerSearch('5+0')(ui);
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
    'waiting-row-shown',
  ]);
});

// regression: live-multiplayer-wrong-time-control
test('a previous 2+1 choice is changed to the requested 5+0 before finding an opponent', async () => {
  const { ui, taps } = loadingScreen();
  await startMultiplayerSearch('5+0')(ui);
  expect(
    await ui.get('multiplayer-open-time-control').attribute('data-time-control')
  ).toBe('5+0');
  expect(taps).toEqual([
    'multiplayer-open-find',
    'multiplayer-open-time-control',
    'multiplayer-time-control-5-0',
    'multiplayer-find',
  ]);
});

test('an unchanged 2+1 clock refuses to start a search requested at 5+0', async () => {
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  ui.get = (id) => ({ ...get(id), key: async () => {} });
  await expect(startMultiplayerSearch('5+0')(ui)).rejects.toThrow(
    '5+0 was not selected'
  );
  expect(taps).not.toContain('multiplayer-find');
});

// regression: multiplayer-find-before-result-paints
// regression: multiplayer-find-fresh-hub-paints-late
// regression: multiplayer-find-folded-result-details
test.each(['result', 'hub', 'folded result'])(
  'Find waits for a delayed %s',
  async (destination) => {
    const { ui, taps } = loadingScreen();
    const get = ui.get.bind(ui);
    let ready = false;
    const details = 'game-result-overlay-details';
    ui.get = (id) => {
      const node = get(id);
      return {
        ...node,
        isVisible: async () =>
          ready &&
          id ===
            (destination === 'hub'
              ? 'multiplayer-find'
              : destination === 'folded result' && !taps.includes(details)
                ? details
                : 'multiplayer-open-find'),
        wait: async (state, options) => {
          expect(id).toBe('multiplayer-find');
          expect(state).toBe('visible');
          expect(options?.visibleOr).toEqual([
            'multiplayer-open-find',
            details,
          ]);
          ready = true;
        },
        expect: {
          ...node.expect,
          visible: async () => {
            expect(ready).toBe(true);
            if (destination !== 'hub')
              expect(taps).toContain('multiplayer-open-find');
          },
        },
      };
    };
    await openMultiplayerFind(ui);
    expect(taps).toEqual(
      destination === 'hub'
        ? []
        : destination === 'result'
          ? ['multiplayer-open-find']
          : [details, 'multiplayer-open-find']
    );
  }
);

test('the fresh Chess menu can finish painting after the game tile is tapped', async () => {
  const { ui, taps } = loadingScreen();
  const get = ui.get.bind(ui);
  let choices = false;
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => {
        if (id === Handles.spaceCreate) return true;
        if (id === 'multiplayer-game') return false;
        if (id === 'game-choice-multiplayer') return choices;
        return node.isVisible();
      },
      expect: {
        ...node.expect,
        visible: async () => {
          if (id === Handles.gameChoices) choices = true;
        },
      },
      tap: async () => {
        if (id === 'game-choice-multiplayer') expect(choices).toBe(true);
        await node.tap();
      },
    };
  };
  await openMultiplayerJourney(ui);
  expect(taps.slice(-2)).toEqual([
    'game-menu-chess',
    'game-choice-multiplayer',
  ]);
});
