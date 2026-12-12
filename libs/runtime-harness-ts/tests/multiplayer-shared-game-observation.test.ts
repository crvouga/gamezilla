import { expect, test } from 'bun:test';
import type { JourneyHost } from '@libs/runtime-harness-ts/journey-types';
import {
  expectSharedMultiplayerGame,
  prepareUnfinishedMultiplayerGame,
} from '@libs/runtime-harness-ts/multiplayer-journey';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  loadingScreen,
  unfinishedSetupHost,
} from './loading-permission-screen';

// regression: multiplayer-shared-game-was-finished
test('the same completed board on both devices is not a newly matched game', async () => {
  const { ui } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="last-match" data-outcome="white"></div>';
  const get = ui.get.bind(ui);
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      expect: {
        ...node.expect,
        visible: async () => {
          if (id === 'multiplayer-open-commands')
            throw new Error('there is no ongoing game');
        },
      },
    };
  };
  const act = async (_name: string, gestures: (ui: Driver) => Promise<void>) =>
    gestures(ui);
  await expect(
    expectSharedMultiplayerGame(
      { act, actAsGuest: act, now: async () => 0 },
      5000
    )
  ).rejects.toThrow('no ongoing game');
});

// regression: battleship-observation-hides-private-setup
test('reading the shared Battleship board leaves each fleet setup open', async () => {
  const { ui, taps } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="fleet" data-outcome="ongoing"></div>';
  const act = async (
    _name: string,
    gestures: (driver: Driver) => Promise<void>
  ) => gestures(ui);
  await expectSharedMultiplayerGame(
    { act, actAsGuest: act, now: async () => 0 },
    5000
  );
  expect(taps).toEqual([]);
});

// regression: multiplayer-recovery-given-inherits-pairing-deadline
test('recovery setup can establish its unfinished game beyond the separate timed pairing assertion', async () => {
  const { ui } = loadingScreen();
  ui.snapshotHtml = async () =>
    '<div data-testid="multiplayer-game" data-game-id="fresh-game" data-outcome="ongoing"></div>';
  const get = ui.get.bind(ui);
  const moves: string[] = [];
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      text: async () => 'White',
      layout: async () => ({ x: 0, y: 0, width: 400, height: 400 }),
      tapAt: async () => {},
      expect: {
        ...node.expect,
        text: async (value) => {
          moves.push(value);
        },
      },
    };
  };
  const clock = { elapsed: 0 };
  const act: JourneyHost['act'] = async (name, gestures) => {
    await gestures(ui);
    if (name === 'observeMultiplayerGame') clock.elapsed += 6000;
  };
  await prepareUnfinishedMultiplayerGame(unfinishedSetupHost(clock, act));
  expect(moves).toEqual(['e4', 'e4', 'e5', 'e5']);
  expect(clock.elapsed).toBe(12000);
});
