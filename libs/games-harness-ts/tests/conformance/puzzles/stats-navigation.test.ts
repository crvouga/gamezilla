import { expect, test } from 'bun:test';
import { showGamePuzzleStats } from '@libs/game-session-harness-ts/puzzle-stats-records';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { fakeProductHarness } from '../../fake-product-harness';
import { forEveryTurnGame } from '../game-suite';

function screenShows(screen: string, handle: string, gameId: string): boolean {
  if (screen === 'lobby')
    return [
      Handles.tabSpaces,
      Handles.spaceCreate,
      Handles.spaceCard('alice'),
    ].includes(handle);
  if (screen === 'join') return handle === Handles.spaceJoin;
  if (screen === 'loading')
    return handle === Handles.spaceClose || handle === Handles.spaceLoading;
  if (handle === Handles.spaceClose || handle === Handles.spaceActive)
    return true;
  if (screen === 'games') return handle === Handles.gameMenu(gameId);
  if (screen === 'game-menu') return handle === Handles.gameChoice('stats');
  return screen === 'stats' && handle === Handles.chessStatsElo;
}

function statsSurface(entryScreen: string, gameId: string) {
  let screen = 'lobby';
  const taps: string[] = [];
  const card = Handles.spaceCard('alice');
  const visible = (handle: string) =>
    handle === Handles.statusCurrentUser || screenShows(screen, handle, gameId);
  const shown = (handle: string): void => {
    if (screen === 'loading' || screen === 'join') screen = 'games';
    expect(visible(handle)).toBe(true);
  };
  const ui = {
    snapshotHtml: async () => `<div data-testid="${card}"></div>`,
    get: (handle: string) => ({
      isVisible: async () => visible(handle),
      wait: async () => shown(handle),
      expect: { visible: async () => shown(handle) },
      tap: async () => {
        if (screen === 'join') screen = 'games';
        expect(visible(handle)).toBe(true);
        taps.push(handle);
        if (handle === card) {
          screen = entryScreen;
        } else if (handle === Handles.gameMenu(gameId)) screen = 'game-menu';
        else if (handle === Handles.gameChoice('stats')) screen = 'stats';
      },
    }),
  };
  const harness = fakeProductHarness({
    actors: new Map([['alice_phone', { ui }]]),
    session: {
      advanceTime: async () => {
        if (screen === 'loading' || screen === 'join') screen = 'games';
      },
      waitForIdle: async () => undefined,
      scheduler: { virtual: true, starvedAdvances: () => 0 },
    },
  });
  return { harness, taps, statsVisible: () => visible(Handles.chessStatsElo) };
}

forEveryTurnGame(import.meta.path, (game) => {
  // regression: chess-stats-host-auto-entry
  // regression: puzzle-stats-fixture-missing-active-space
  test.each(['games', 'loading', 'join'])(
    'stats navigation when host entry initially shows %s',
    async (entryScreen) => {
      const surface = statsSurface(entryScreen, game.shared.id);
      await Promise.resolve(
        showGamePuzzleStats.act(surface.harness, 'alice_phone', game.shared.id)
      );
      expect(surface.statsVisible()).toBe(true);
      expect(
        surface.taps.filter((handle) => handle === Handles.spaceJoin)
      ).toHaveLength(0);
    }
  );
});
