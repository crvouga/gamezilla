import { afterEach, expect, test } from 'bun:test';
import { useUnfinishedGame } from '@libs/game-matchmaking-client-ts/use-unfinished-game';
import {
  AppGamesProvider,
  createDeferredGameRegistry,
  type GameRegistry,
} from '@libs/spaces-client-ts/games-provider';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { RegisteredTurnGame } from '@pkgs/turn-game-shared-ts/game-rules';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup } from '@solidjs/testing-library';
import { createEffect, Errored } from 'solid-js';
import { fakeSyncEngine } from './fake-sync-engine';
import {
  frameFixture,
  presentationFixture,
} from './multiplayer-presentation-fixture';

afterEach(cleanup);

const USER_ID = '11111111-1111-4111-8111-111111111111';

const stubTurnGame: RegisteredTurnGame = {
  rules: {
    id: 'stub-match',
    recognizes: (position) => position.startsWith('stub:'),
    initial: () => 'stub:0',
    play: () => null,
    replay: () => 'stub:0',
    legal: () => [],
    canWin: () => true,
    moves: () => [],
  },
  capabilities: {
    history: { record: () => '' },
    matchmaking: {
      namespace: 'stub-match/',
      notice: {
        side: (side) => side,
        ending: () => undefined,
      },
    },
  },
};

const stubGameDefinition: GameRegistry['games'][number] = {
  id: 'stub-match',
  registration: stubTurnGame,
  turnGame: stubTurnGame,
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};

const stubGameClient: GameRegistry['clients'][number] = {
  id: 'stub-match',
  title: 'Stub Match',
  bots: false,
  motif: 'stub',
  presentation: {
    ...presentationFixture(frameFixture()),
    id: 'stub-match',
    name: () => 'Stub Match',
  },
  MainMenu: () => null,
};

function ongoingMatchEngine() {
  return Object.assign(
    fakeSyncEngine({
      subscribeQuery: () => ({
        unsubscribe: () => undefined,
        waitForFirstSync: async () => undefined,
      }),
      status: {
        getSnapshot: () => INITIAL_SYNC_STATUS,
        subscribe: () => () => undefined,
      },
    }),
    {
      watch: (query: Sql<Record<string, unknown>>) => ({
        getSnapshot: () =>
          query.sql.includes('FROM chess_multiplayer_games')
            ? [
                {
                  fen: 'stub:1',
                  pgn: '',
                  time_control: 'stub-match/5+0',
                  turn: USER_ID,
                  white_id: USER_ID,
                  black_id: 'bob-2',
                  red_id: null,
                  blue_id: null,
                },
              ]
            : [],
        getHydrated: () => true,
        subscribe: () => () => undefined,
      }),
    }
  );
}

async function flushAsync(turns = 16): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

test('useUnfinishedGame waits for deferred game rules instead of crashing on an ongoing match', async () => {
  const deferred = Promise.withResolvers<GameRegistry>();
  let loadCalls = 0;
  const registry = createDeferredGameRegistry(() => {
    loadCalls += 1;
    return deferred.promise;
  });

  const errors: unknown[] = [];
  let latestGame: ReturnType<ReturnType<typeof useUnfinishedGame>['game']> =
    null;
  let latestLoading = false;
  const time = createHarnessClock();

  function Probe() {
    const unfinished = useUnfinishedGame({ myId: () => USER_ID });
    createEffect(
      () => ({ game: unfinished.game(), loading: unfinished.isLoading() }),
      (now) => {
        latestGame = now.game;
        latestLoading = now.loading;
      }
    );
    return null;
  }

  const view = renderWithI18n(() => (
    <Errored
      fallback={(error) => {
        errors.push(error());
        return null;
      }}
    >
      <ClockProvider clock={time.clock} timers={time.timers}>
        <IdProvider createId={() => 'id-1'} random={() => 0.5}>
          <SyncEngineProvider value={ongoingMatchEngine()}>
            <AppGamesProvider registry={registry}>
              <Probe />
            </AppGamesProvider>
          </SyncEngineProvider>
        </IdProvider>
      </ClockProvider>
    </Errored>
  ));

  await flushAsync();
  expect(errors).toEqual([]);
  expect(latestLoading).toBe(true);
  expect(latestGame).toBeNull();
  expect(loadCalls).toBe(1);

  deferred.resolve({
    games: [stubGameDefinition],
    clients: [stubGameClient],
  });
  await flushAsync();

  expect(errors).toEqual([]);
  expect(latestLoading).toBe(false);
  expect(latestGame).toMatchObject({
    kind: 'matched',
    gameId: 'stub-match',
  });
  view.unmount();
});
