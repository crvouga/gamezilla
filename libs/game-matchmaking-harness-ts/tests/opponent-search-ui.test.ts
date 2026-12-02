import { expect, test } from 'bun:test';
import { requestGameOpponent } from '@libs/game-matchmaking-harness-ts/multiplayer-search-ui';
import { withOpponentSearchCleanup } from '@libs/game-matchmaking-harness-ts/opponent-search-cleanup';
import { fakeOpenHarness } from './fake-open-harness';
import { partialProductHarness } from './partial-harness-fixture';
import { searchHub } from './search-hub-fixture';

test('an immediate assignment completes the ordinary search without requiring a waiting screen', async () => {
  const requests = () =>
    pressed.filter((id) => id === 'multiplayer-find').length;
  const { ui, pressed } = searchHub(
    (id) => id === 'multiplayer-game' && requests() === 1
  );
  const s = partialProductHarness({
    session: { scheduler: { virtual: true } },
    actors: new Map([['alice', { ui }]]),
  });
  await Promise.resolve(requestGameOpponent.act(s, 'alice', '2+1'));
  let disposed = 0;
  const run = withOpponentSearchCleanup(
    fakeOpenHarness({
      surface: s,
      dispose: async () => {
        disposed += 1;
      },
    })
  );
  await run[Symbol.asyncDispose]();
  expect(pressed).toEqual([
    'multiplayer-open-time-control',
    'multiplayer-time-control-2-1',
    'multiplayer-find',
  ]);
  expect(disposed).toBe(1);
});
