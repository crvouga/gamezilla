import { expect, test } from 'bun:test';
import { showMultiplayerMoveList } from '@libs/game-matchmaking-harness-ts/multiplayer-places';
import { partialProductHarness } from './partial-harness-fixture';

// regression: battleship-watcher-result-covers-history
test('a watcher opens Review when the result dialog covers the first move', async () => {
  let place = 'result';
  const ui = {
    get: (id: string) => ({
      isVisible: async () =>
        id === 'multiplayer-screen' ||
        id === 'multiplayer-move-list' ||
        (place === 'moves' && id === 'multiplayer-moves-close') ||
        (place === 'result' &&
          (id === 'game-result-close' || id === 'multiplayer-open-moves')),
      attribute: async (name: string) =>
        name === 'data-stage' ? 'finished' : place,
      tap: async () => {
        expect(id).toBe('multiplayer-open-moves');
        place = 'moves';
      },
    }),
  };
  const harness = partialProductHarness({
    session: { scheduler: { virtual: true } },
    actors: new Map([['carol', { ui }]]),
  });
  expect(await showMultiplayerMoveList(harness, 'carol')).toBe(true);
  expect(place).toBe('moves');
  expect(await showMultiplayerMoveList(harness, 'carol')).toBe(false);
});

// regression: matched-move-list-container-hides-rows
test('a visible stage history container does not replace opening the readable move list', async () => {
  let place = 'stage';
  const presses: string[] = [];
  const ui = {
    get: (id: string) => ({
      isVisible: async () =>
        id === 'multiplayer-screen' ||
        id === 'multiplayer-move-list' ||
        (place === 'moves' && id === 'multiplayer-moves-close') ||
        (place === 'stage' && id === 'multiplayer-open-moves'),
      attribute: async (name: string) =>
        name === 'data-stage' ? 'playing' : place,
      tap: async () => {
        presses.push(id);
        place = 'moves';
      },
    }),
  };
  const harness = partialProductHarness({
    session: { scheduler: { virtual: true } },
    actors: new Map([['alice', { ui }]]),
  });
  expect(await showMultiplayerMoveList(harness, 'alice')).toBe(true);
  expect(place).toBe('moves');
  expect(presses).toEqual(['multiplayer-open-moves']);
  expect(await showMultiplayerMoveList(harness, 'alice')).toBe(false);
  expect(presses).toHaveLength(1);
});
