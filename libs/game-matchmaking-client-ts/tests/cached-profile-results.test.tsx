import { afterEach, expect, test } from 'bun:test';
import { SyncedMatchActivity } from '@libs/game-matchmaking-client-ts/profile-match-activity';
import { SyncedMatchLeaderboard } from '@libs/game-matchmaking-client-ts/profile-match-leaderboard';
import {
  matchActivity,
  matchLeaderboard,
  matchRecord,
  PROFILE_MATCH_QUERIES,
} from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { createLocalSyncEngine } from '@pkgs/sync-engine-client-ts/create-local-sync-engine';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { sessionQuery } from '@pkgs/sync-engine-results-shared-ts/session-queries';
import { hashResultSnapshot } from '@pkgs/sync-engine-shared-ts/canonical';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { syncEngineLocalSchema } from '@pkgs/sync-engine-shared-ts/tables';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

type Db = ReturnType<typeof SqlClientImplBunSqlite.openMemory>;

const ME = 'me';
const REGISTRY = queryRegistry(PROFILE_MATCH_QUERIES);

type ServerValues = Readonly<Record<string, unknown>>;

const POPULATED: ServerValues = {
  matchRecord: { finished: 12, won: 7, drawn: 2 },
  matchActivity: {
    recent: [
      {
        id: 'g1',
        gameId: null,
        result: 'won',
        startedAt: '2026-11-30T07:00:00Z',
      },
      {
        id: 'g2',
        gameId: null,
        result: 'lost',
        startedAt: '2026-11-29T07:00:00Z',
      },
    ],
  },
  matchLeaderboard: {
    overall: {
      entries: [{ person: ME, wins: 7, games: 12, rank: 1 }],
      total: 1,
    },
    games: [],
  },
};

const EMPTY: ServerValues = {
  matchRecord: { finished: 0, won: 0, drawn: 0 },
  matchActivity: { recent: [] },
  matchLeaderboard: { overall: { entries: [], total: 0 }, games: [] },
};

function okResponse(value: unknown, checkpoint: string): QueryResponse {
  const result = {
    value,
    sources: ['chess_multiplayer_games'],
    sourceAsOf: null,
    period: null,
  };
  return { status: 'ok', checkpoint, hash: hashResultSnapshot(result), result };
}

async function openEngine(
  db: Db,
  postQueries: (names: readonly string[]) => Promise<readonly QueryResponse[]>
): Promise<SyncEngine> {
  const time = createHarnessClock({ startMs: Date.UTC(2026, 11, 1) });
  return createLocalSyncEngine({
    db,
    localSchema: { domainSchema: syncEngineLocalSchema, cacheTableNames: [] },
    mutationRegistry: {},
    getMutationEnv: () => ({
      actorId: ME,
      deviceId: 'device',
      accountId: ME,
      isAnon: false,
      now: () => new Date(time.clock.now()),
      createId: () => 'id',
    }),
    getClientId: () => 'device',
    sessionQueries: [
      sessionQuery(matchRecord, { userId: ME }),
      sessionQuery(matchActivity, { userId: ME }),
      sessionQuery(matchLeaderboard, { userId: ME }),
    ],
    postQueries: (requests) => postQueries(requests.map((r) => r.name)),
    postMutations: async () => ({
      ok: true,
      serverTimeMs: 0,
      verdicts: [],
      ackSeq: 0,
    }),
    isAuthRevoked: () => false,
    deleteDatabase: async () => undefined,
    now: time.clock.now,
    timers: time.timers,
    createId: () => 'id',
    reconcileIntervalMs: 0,
    enableMutationUpload: false,
    queryRegistry: REGISTRY,
  });
}

async function downloadOnce(db: Db, values: ServerValues): Promise<void> {
  const engine = await openEngine(db, async (names) =>
    names.map((name, index) =>
      okResponse(values[name], `${String(index + 1)}`.padStart(4, '0'))
    )
  );
  await engine.connect();
  await engine.waitForFirstSync();
  await engine.disconnect();
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 300; turn += 1) {
    await Promise.resolve();
    flush();
  }
}

const WAITING_INDICATORS =
  '[aria-busy="true"], [role="status"], [data-component="LoadingState"], [data-component="Spinner"]';

function revealDelayed(indicator: Element): boolean {
  return (
    indicator.closest('.loadingReveal') !== null ||
    indicator.querySelector('.loadingReveal') !== null
  );
}

async function renderWhileOffline(db: Db) {
  const engine = await openEngine(
    db,
    () => new Promise<never>(() => undefined)
  );
  const time = createHarnessClock();
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <SyncEngineProvider value={engine}>
            <div data-waits-in-order>
              <SyncedMatchActivity userId={ME} />
              <SyncedMatchLeaderboard userId={ME} />
            </div>
          </SyncEngineProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  const sightings: string[] = [];
  const watch = (): void => {
    for (const found of view.container.querySelectorAll(WAITING_INDICATORS))
      if (!revealDelayed(found)) sightings.push(found.outerHTML.slice(0, 80));
  };
  const observer = new MutationObserver(watch);
  observer.observe(view.container, {
    subtree: true,
    childList: true,
    attributes: true,
  });
  await engine.connect();
  await settle();
  watch();
  observer.disconnect();
  return { view, sightings, engine };
}

test('a cached populated record and leaderboard render with the network hanging, and never show a waiting state', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  await downloadOnce(db, POPULATED);
  const { view, sightings, engine } = await renderWhileOffline(db);
  expect(view.getByTestId('profile-matches-finished').textContent).toContain(
    '12'
  );
  expect(view.getByTestId('profile-matches-won').textContent).toContain('7');
  expect(view.getByTestId('profile-match-activity-feed')).toBeDefined();
  expect(view.getByTestId(`profile-standing-${ME}`).textContent).toContain(
    'You'
  );
  expect(sightings).toEqual([]);
  await engine.disconnect();
});

test('a cached confirmed-empty record renders its empty states, not a loader and not a missing card', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  await downloadOnce(db, EMPTY);
  const { view, sightings, engine } = await renderWhileOffline(db);
  expect(view.getByTestId('profile-matches-finished').textContent).toContain(
    '0'
  );
  expect(view.getByTestId('profile-match-activity-empty')).toBeDefined();
  expect(view.getByTestId('profile-leaderboard-empty')).toBeDefined();
  expect(sightings).toEqual([]);
  await engine.disconnect();
});

test('a result never downloaded shows a stable downloading state instead of zeros or an empty board', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  const { view, engine } = await renderWhileOffline(db);
  expect(view.queryByTestId('profile-matches-finished')).toBeNull();
  expect(view.queryByTestId('profile-match-activity-empty')).toBeNull();
  expect(view.queryByTestId('profile-leaderboard-empty')).toBeNull();
  expect(view.getByTestId('profile-match-leaderboard')).toBeDefined();
  await engine.disconnect();
});
