import { expect, test } from 'bun:test';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { settleDueGame } from '@libs/game-matchmaking-shared-ts/settle-due-game';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { matchmakingOwners } from '@pkgs/matchmaking-sql-shared-ts/tables';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { type Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { seedMultiplayerGame } from './seed-multiplayer-game';

const rules: GameRules = {
  id: 'stub',
  recognizes: (position) => position.startsWith('stub:'),
  initial: () => 'stub:start',
  play: () => null,
  replay: () => 'stub:start',
  legal: () => [],
  canWin: () => true,
  moves: () => [],
};
const GAMES = createTurnGames([{ rules, capabilities: {} }]);

const DUE: MultiplayerGame = {
  id: 'game-1',
  white_id: 'white-user',
  black_id: 'black-user',
  fen: 'stub:after-two',
  pgn: '',
  revision: 2,
  turn: 'white-user',
  outcome: 'ongoing',
  reason: null,
  time_control: '1+0',
  white_ms: 1_000,
  black_ms: 60_000,
  clock_at_ms: 0,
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

const TABLES = [...MULTIPLAYER_TABLES, matchmakingOwners];

// regression: matched-game-sweep-ends-a-game-twice
test('a game resigned while the sweep waited for its lock is not ended, rated or freed again', async () => {
  const db = await openConformanceDb(TABLES);
  try {
    await seedMultiplayerGame(db, DUE);
    let resignationWaiting = true;
    const writes: string[] = [];
    const text = (query: Sql<unknown>) => query.strings.join('?');
    const tx: SqlTx = {
      query: async (query) => {
        const statement = text(query);
        if (statement.includes('INSERT INTO matchmaking_owners')) {
          if (resignationWaiting)
            await db.run(sql`UPDATE chess_multiplayer_games
              SET outcome = ${'black'}, reason = ${'resignation'}, revision = ${3},
                white_rating_diff = ${-8}, black_rating_diff = ${8}
              WHERE id = ${DUE.id}`);
          resignationWaiting = false;
        } else if (
          !statement.includes('FROM chess_multiplayer_games') &&
          !statement.includes('FROM matchmaking_owners')
        )
          writes.push(statement);
        return db.query(query);
      },
      run: async (query) => {
        writes.push(text(query));
        return db.run(query);
      },
    };

    const notified = await settleDueGame(
      tx,
      { gameId: 'game-1', nowMs: 1_000, createId: () => 'id' },
      GAMES
    );

    expect(resignationWaiting).toBe(false);
    expect(notified).toEqual([]);
    expect(writes).toEqual([]);
    const rows = await db.query(sql<{ reason: string | null }>`
      SELECT reason FROM chess_multiplayer_games WHERE id = ${DUE.id}`);
    expect(rows[0]?.reason).toBe('resignation');
  } finally {
    await db.disconnect();
  }
});

// regression: obsolete-multiplayer-deadline-takes-owner-locks
test.each([
  { label: 'finished', game: { ...DUE, outcome: 'black' as const } },
  { label: 'moved to a later deadline', game: { ...DUE, white_ms: 2_000 } },
  { label: 'paused', game: { ...DUE, paused_at_ms: 500 } },
])(
  'an obsolete deadline for a game that is $label does not lock either player',
  async ({ game }) => {
    const db = await openConformanceDb(TABLES);
    try {
      await seedMultiplayerGame(db, game);
      let reads = 0;
      const writes: string[] = [];
      const tx: SqlTx = {
        query: (query) => {
          reads++;
          return db.query(query);
        },
        run: async (query) => {
          writes.push(query.strings.join('?'));
          return db.run(query);
        },
      };
      expect(
        await settleDueGame(
          tx,
          { gameId: 'game-1', nowMs: 1_000, createId: () => 'id' },
          GAMES
        )
      ).toEqual([]);
      expect(reads).toBe(1);
      expect(writes).toEqual([]);
    } finally {
      await db.disconnect();
    }
  }
);
