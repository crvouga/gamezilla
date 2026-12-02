import { Database } from 'bun:sqlite';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import {
  boardOnly,
  fixedPlayers,
  type GameFrame,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  GamePositionRules,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';

export const MATCH: MultiplayerGame = {
  id: 'match',
  white_id: 'alice',
  black_id: 'bob',
  fen: 'fixture:live',
  pgn: '',
  revision: 2,
  turn: 'alice',
  outcome: 'ongoing',
  reason: null,
  time_control: null,
  white_ms: null,
  black_ms: null,
  clock_at_ms: null,
  paused_at_ms: null,
  draw_offer_by: null,
  rematch_offer_by: null,
  rematch_of: null,
  white_rating: null,
  black_rating: null,
  white_rating_diff: null,
  black_rating_diff: null,
  setup_ready: null,
};

export const VIEWER = {
  myId: 'alice',
  participant: true,
  opponentName: 'Bob',
  opponentRating: '1500',
};

type Profiles = Readonly<Record<string, string | null | undefined>>;

const DELETED_AT = '2026-11-26T21:44:20Z';

/** Stands in for a member this fixture never reaches: calling it throws. */
const unused = (member: string) => (): never => {
  throw new Error(`The matchmaking fixture does not use ${member}`);
};

/** The profile rows the fixture knows, in a real SQLite table. */
function profileTable(profiles: Profiles): Database {
  const db = new Database(':memory:');
  db.run(
    'CREATE TABLE profile (id TEXT PRIMARY KEY, username TEXT, deleted_at TEXT)'
  );
  for (const [id, username] of Object.entries(profiles)) {
    if (username === undefined) continue;
    db.run('INSERT INTO profile (id, username, deleted_at) VALUES (?, ?, ?)', [
      id,
      username ?? '',
      username === null ? DELETED_AT : null,
    ]);
  }
  return db;
}

/**
 * A lookup by profile id answers the id, name and deletion of that profile,
 * as the fixture always has; any other value has no rows. The profiles are
 * read on each snapshot, so a name the caller changes is seen as it changes.
 */
function profileRows<T extends Record<string, unknown>>(
  profiles: Profiles,
  query: Sql<T>
): readonly T[] {
  const [id] = query.values;
  if (typeof id !== 'string') return [];
  const db = profileTable(profiles);
  try {
    return db
      .query<T, [string]>(
        'SELECT id, username, deleted_at FROM profile WHERE id = ?'
      )
      .all(id);
  } finally {
    db.close();
  }
}

const engine = (profiles: Profiles): SyncEngine => ({
  db: new SqlClientImplBunSqlite(new Database(':memory:')),
  watch: <T extends Record<string, unknown>>(query: Sql<T>) => ({
    getSnapshot: () => profileRows(profiles, query),
    getHydrated: () => true,
    subscribe: () => () => undefined,
  }),
  openQuery: unused('openQuery'),
  connect: unused('connect'),
  disconnect: unused('disconnect'),
  clearLocalData: unused('clearLocalData'),
  waitForFirstSync: unused('waitForFirstSync'),
  refreshQueries: unused('refreshQueries'),
  subscribeQuery: () => ({
    unsubscribe: () => undefined,
    waitForFirstSync: unused('waitForFirstSync'),
  }),
  subscribeQueries: unused('subscribeQueries'),
  status: {
    getSnapshot: () => INITIAL_SYNC_STATUS,
    subscribe: () => () => undefined,
  },
  mutationOutcome: unused('mutationOutcome'),
  mutationFeedback: unused('mutationFeedback'),
  openOperation: unused('openOperation'),
  listRejections: unused('listRejections'),
  unheardRefusals: unused('unheardRefusals'),
  pendingMutationCount: unused('pendingMutationCount'),
  blobs: { put: unused('blobs.put') },
  cancelUnacceptedMutation: unused('cancelUnacceptedMutation'),
  wakeUploads: unused('wakeUploads'),
  notifyLocalMutation: unused('notifyLocalMutation'),
  ensurePush: unused('ensurePush'),
  registerMutationDrain: unused('registerMutationDrain'),
});

export function frameFixture(
  overrides: Partial<GameFrame<JSX.Element>> = {},
  seats: Partial<GameFrame<JSX.Element>['seats']> = {}
): GameFrame<JSX.Element> {
  return {
    drawOffers: true,
    players: fixedPlayers(2),
    options: [],
    seats: {
      look: () => ({ color: 1, mark: 'Pawn' }),
      stat: () => null,
      facts: () => [],
      out: () => false,
      ...seats,
    },
    createBoard: boardOnly(() => null),
    turnStatus: () => null,
    result: () => ({ scoreLabel: null, standings: [] }),
    ...overrides,
  };
}

export function presentationFixture(
  frame: GameFrame<JSX.Element>
): GamePresentation<JSX.Element> {
  return {
    id: 'fixture',
    name: () => 'Fleet',
    canFlip: true,
    cues: () => [],
    Board: () => null,
    sideLabel: (side) => side,
    frame,
    endingDescription: (reason) => reason,
    endingLabel: (reason) => reason,
  };
}

const fixtureRules: GamePositionRules = {
  id: 'fixture',
  recognizes: unused('recognizes'),
  initial: unused('initial'),
};

const fixtureTurnGames: TurnGames = {
  games: [],
  forPosition: () => fixtureRules,
  byId: unused('byId'),
  turnsForPosition: unused('turnsForPosition'),
  simulation: unused('simulation'),
  forControl: unused('forControl'),
  offers: unused('offers'),
  capability: unused('capability'),
};

export function renderMatchFrame(
  frame: GameFrame<JSX.Element>,
  children: () => JSX.Element,
  profiles: Profiles = {}
) {
  const presentation = presentationFixture(frame);
  return renderWithI18n(() => (
    <ThemeProvider>
      <ModerationProvider rules={shippedModerationRules()}>
        <SyncEngineProvider value={engine(profiles)}>
          <TurnGamesProvider
            rules={fixtureTurnGames}
            presentations={[presentation]}
          >
            {children()}
          </TurnGamesProvider>
        </SyncEngineProvider>
      </ModerationProvider>
    </ThemeProvider>
  ));
}
