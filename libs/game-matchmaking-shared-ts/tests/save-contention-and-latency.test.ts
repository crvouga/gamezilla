import { expect, test } from 'bun:test';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { playMultiplayerMoveMutation } from '@libs/game-matchmaking-shared-ts/play-multiplayer-move-mutation';
import { CASE_NOW_MS } from '@libs/permissions-shared-ts/people';
import {
  mutationEnvFor,
  openConformanceDb,
} from '@libs/permissions-shared-ts/world';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import {
  lockOwner,
  lockOwners,
} from '@pkgs/matchmaking-sql-shared-ts/owner-repository';
import { matchmakingOwners } from '@pkgs/matchmaking-sql-shared-ts/tables';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { attachRequestReadScope } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { countingRules } from './counting-rules';
import { seedMultiplayerGame } from './seed-multiplayer-game';

const billing = defineTable({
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

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

function wrapTxTracker(inner: SqlTx) {
  const statements: string[] = [];
  let inFlight = 0;
  let waves = 0;
  const runTracked = async <T>(
    text: string,
    exec: () => Promise<T>
  ): Promise<T> => {
    statements.push(text.trim());
    if (inFlight === 0) waves += 1;
    inFlight += 1;
    try {
      await yieldMicrotasks(2);
      return await exec();
    } finally {
      inFlight -= 1;
    }
  };
  const tx: SqlTx = attachRequestReadScope({
    query: (q) => runTracked(q.sql, () => inner.query(q)),
    run: (q) => runTracked(q.sql, () => inner.run(q)),
  });
  return { tx, statements, waves: () => waves };
}

test('lockOwner and lockOwners read existing owners without INSERT statements and batch multi-owner lookups', async () => {
  const db = await openConformanceDb([matchmakingOwners]);
  try {
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${'alice'}, ${'search-1'}, ${false}), (${'bob'}, ${null}, ${true})`);

    const single = wrapTxTracker(db);
    const alice = await lockOwner(
      single.tx,
      'alice',
      new Date(1_000).toISOString()
    );
    expect(alice.current_id).toBe('search-1');
    expect(Boolean(alice.available)).toBe(false);
    expect(single.statements).toHaveLength(1);
    expect(
      single.statements.some((s) =>
        s.includes('INSERT INTO matchmaking_owners')
      )
    ).toBe(false);

    const multi = wrapTxTracker(db);
    await lockOwners(multi.tx, ['bob', 'alice'], new Date(1_000).toISOString());
    expect(multi.statements).toHaveLength(1);
    expect(multi.waves()).toBe(1);
    expect(
      multi.statements.some((s) => s.includes('INSERT INTO matchmaking_owners'))
    ).toBe(false);

    const mixed = wrapTxTracker(db);
    await lockOwners(
      mixed.tx,
      ['alice', 'charlie'],
      new Date(1_000).toISOString()
    );
    expect(mixed.statements).toHaveLength(2);
    const charlie = await db.query(
      sql<{
        readonly id: string;
      }>`SELECT id FROM matchmaking_owners WHERE id = ${'charlie'}`
    );
    expect(charlie).toEqual([{ id: 'charlie' }]);
  } finally {
    await db.disconnect();
  }
});

function stubTurnGames() {
  return createTurnGames([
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
}

async function seedOngoingMoveFixture(
  db: Awaited<ReturnType<typeof openConformanceDb>>,
  actorId: string
): Promise<void> {
  await reconcileOutbox(db);
  await db.run(sql`INSERT INTO spaces (id, host_id, host_member_id)
    VALUES (${'space-1'}, ${actorId}, ${actorId})`);
  await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
    VALUES (${actorId}, ${null}, ${true}), (${'opponent'}, ${null}, ${true})`);
  await seedMultiplayerGame(db, {
    id: 'game-1',
    white_id: actorId,
    black_id: 'opponent',
    fen: 'stub:0',
    revision: 0,
    turn: actorId,
    outcome: 'ongoing',
    time_control: '5+0',
    white_ms: 300_000,
    black_ms: 300_000,
    clock_at_ms: CASE_NOW_MS,
  });
  await db.run(sql`INSERT INTO chess_multiplayer_players (id, game_id, owner_id)
    VALUES (${'p-1'}, ${'game-1'}, ${actorId}), (${'p-2'}, ${'game-1'}, ${'opponent'})`);
}

test('server-side playMultiplayerMove avoids INSERT matchmaking_owners and collapses redundant reads and sequential writes', async () => {
  const db = await openConformanceDb([
    ...MULTIPLAYER_TABLES,
    ...SPACES_TABLES,
    billing,
    matchmakingOwners,
  ]);
  try {
    const env = mutationEnvFor('free account', CASE_NOW_MS);
    await seedOngoingMoveFixture(db, env.actorId);
    const tracked = wrapTxTracker(db);
    await playMultiplayerMoveMutation.run(
      { tx: tracked.tx, env: { ...env, turnGames: stubTurnGames() } },
      {
        spaceId: 'space-1',
        gameId: 'game-1',
        requestId: 'req-1',
        revision: 0,
        uci: 'count',
      }
    );

    expect(
      tracked.statements.some((s) =>
        s.includes('INSERT INTO matchmaking_owners')
      )
    ).toBe(false);
    expect(tracked.waves()).toBeLessThanOrEqual(6);
  } finally {
    await db.disconnect();
  }
});
