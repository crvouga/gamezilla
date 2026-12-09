import { expect, test } from 'bun:test';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { lockOwners } from '@pkgs/matchmaking-sql-shared-ts/owner-repository';

const billingSubscriptions = defineTable({
  domain: 'billing',
  name: 'billing_subscriptions',
  columns: {
    account_id: 'text',
    status: 'text',
    current_period_end: 'timestamp',
    cancel_at_period_end: 'boolean',
    confirmed_at: 'timestamp',
  },
});

import { matchmakingOwners } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { countingRules } from './counting-rules';
import { seedMultiplayerGame } from './seed-multiplayer-game';

const GAMES = createTurnGames([
  {
    rules: countingRules('stub'),
    capabilities: {
      matchmaking: {
        clockChoices: true as const,
        namespace: '',
        notice: {
          side: (side) => side,
          ending: () => undefined,
          timeoutDraw: () => 'drawn on time',
        },
      },
      history: { record: () => '' },
    },
    unprefixedNamespace: true as const,
  },
]);

const GAME: MultiplayerGame = {
  id: 'game-1',
  white_id: 'alice',
  black_id: 'bob',
  fen: 'stub:0',
  pgn: '',
  revision: 0,
  turn: 'alice',
  outcome: 'ongoing',
  reason: null,
  time_control: '5+0',
  white_ms: 300_000,
  black_ms: 300_000,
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

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

test('lockOwners reads all existing owners in one batched SELECT without INSERT writes', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${null}, ${true}), (${'bob'}, ${null}, ${true})`);
    const statements: string[] = [];
    const tx: SqlTx = {
      query: (q) => {
        statements.push(q.sql.trim());
        return db.query(q);
      },
      run: (q) => {
        statements.push(q.sql.trim());
        return db.run(q);
      },
    };

    await lockOwners(tx, ['bob', 'alice'], new Date(1_000).toISOString());

    expect(statements).toHaveLength(1);
    expect(statements[0]).toStartWith('SELECT');
    expect(
      statements.some((s) => s.includes('INSERT INTO matchmaking_owners'))
    ).toBe(false);
  } finally {
    await db.disconnect();
  }
});

function createTrackedTx(db: SqlTx) {
  let inFlight = 0;
  let waves = 0;
  const statements: Array<{ readonly sql: string; readonly wave: number }> = [];
  const track = async <T>(text: string, work: () => Promise<T>): Promise<T> => {
    if (inFlight === 0) waves += 1;
    const wave = waves;
    inFlight += 1;
    statements.push({ sql: text.trim(), wave });
    await yieldMicrotasks(2);
    try {
      return await work();
    } finally {
      inFlight -= 1;
    }
  };
  return {
    tx: {
      query: (q) => track(q.sql, () => db.query(q)),
      run: (q) => track(q.sql, () => db.run(q)),
    } satisfies SqlTx,
    statements,
    waves: () => waves,
  };
}

test('playMultiplayerMove on server pipelines reads and writes into minimal waves without duplicate game or owner queries', async () => {
  const db = await openConformanceDb([
    ...MULTIPLAYER_TABLES,
    ...SPACES_TABLES,
    matchmakingOwners,
    billingSubscriptions,
  ]);
  try {
    await reconcileOutbox(db);
    await db.run(sql`INSERT INTO spaces (id, title, host_id, host_member_id, host_account_id)
      VALUES (${'space-1'}, ${'Room'}, ${'alice'}, ${'alice'}, ${'alice'})`);
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${null}, ${false}), (${'bob'}, ${null}, ${false})`);
    await seedMultiplayerGame(db, GAME);
    await db.run(sql`INSERT INTO chess_multiplayer_players (id, owner_id, game_id)
      VALUES (${'p-alice'}, ${'alice'}, ${GAME.id}), (${'p-bob'}, ${'bob'}, ${GAME.id})`);

    const tracker = createTrackedTx(db);
    let idSeq = 0;
    await playMultiplayerMoveMutation.run(
      {
        tx: tracker.tx,
        env: {
          actorId: 'alice',
          accountId: 'alice',
          deviceId: 'dev-1',
          isAnon: false,
          now: () => new Date(1_000),
          serverNow: () => new Date(1_000),
          createId: () => `id-${++idSeq}`,
          turnGames: GAMES,
        },
      },
      {
        spaceId: 'space-1',
        gameId: 'game-1',
        requestId: 'req-1',
        revision: 0,
        uci: 'count',
      }
    );

    const gameReads = tracker.statements.filter(
      (entry) =>
        entry.sql.includes('FROM chess_multiplayer_games') &&
        entry.sql.startsWith('SELECT')
    );
    expect(gameReads).toHaveLength(1);
    expect(
      tracker.statements.some((entry) =>
        entry.sql.includes('INSERT INTO matchmaking_owners')
      )
    ).toBe(false);
    expect(tracker.waves()).toBeLessThanOrEqual(3);
  } finally {
    await db.disconnect();
  }
});
