import { expect, test } from 'bun:test';
import { offeredMatchChoices } from '@libs/game-matchmaking-shared-ts/match-choice';
import {
  acceptGameMatch,
  formGameMatches,
} from '@libs/game-matchmaking-shared-ts/match-handoff';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { opponentPoolSignature } from '@libs/game-matchmaking-shared-ts/search-config';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import {
  matchmakingActivePartitions,
  matchmakingOwners,
  matchmakingRequests,
  matchmakingRestrictions,
  matchmakingWaiting,
} from '@pkgs/matchmaking-sql-shared-ts/tables';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  createTurnGames,
  type RegisteredTurnGame,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { countingRules } from './counting-rules';

function game(id: string, unprefixed: boolean): RegisteredTurnGame {
  return {
    rules: countingRules(id),
    capabilities: {
      matchmaking: {
        clockChoices: true as const,
        namespace: unprefixed ? '' : `${id}/`,
        notice: {
          side: (side) => side,
          ending: () => undefined,
          timeoutDraw: () => 'drawn on time',
        },
      },
      history: { record: () => '' },
    },
    ...(unprefixed ? { unprefixedNamespace: true as const } : {}),
  };
}
const rules = createTurnGames([game('first', true), game('second', false)]);

const TABLES = [
  ...MULTIPLAYER_TABLES,
  matchmakingActivePartitions,
  matchmakingOwners,
  matchmakingRequests,
  matchmakingRestrictions,
  matchmakingWaiting,
];

// One person waits in each pool signature, so each pool is a real formation
// candidate; the database answers the formation reads as it would in production.
async function seedWaiting(
  db: SqlClient,
  waitingPools: readonly string[]
): Promise<void> {
  for (const [index, signature] of waitingPools.entries()) {
    const owner = `waiting-${String(index)}`;
    const searchId = `search-${owner}`;
    await db.run(sql`INSERT INTO matchmaking_owners (id, current_id, available)
      VALUES (${owner}, ${searchId}, ${true})`);
    await db.run(sql`INSERT INTO matchmaking_waiting (id, owner_id, partition_signature, group_size, joined_at, data, formulas)
      VALUES (${searchId}, ${owner}, ${signature}, ${2}, ${0}, ${'{}'}, ${'[]'})`);
  }
}

async function recordingTx(waitingPools: readonly string[]) {
  const db = await openConformanceDb(TABLES);
  await reconcileOutbox(db);
  await seedWaiting(db, waitingPools);
  const statements: string[] = [];
  const tx: SqlTx = {
    query: (query) => {
      statements.push(query.sql);
      return db.query(query);
    },
    run: (query) => {
      statements.push(query.sql);
      return db.run(query);
    },
  };
  const passes = () =>
    statements.filter((text) => text.includes('matchmaking_active_partitions'))
      .length;
  return { db, tx, statements, passes };
}

const ports = {
  nowMs: Date.parse('2026-10-01T00:00:00.000Z'),
  createId: () => 'id',
};

// regression: matchmaking-formation-pass-per-time-control
test('a formation pass costs nothing for time controls nobody is waiting in', async () => {
  expect(offeredMatchChoices(rules).length).toBeGreaterThanOrEqual(20);
  const idle = await recordingTx([]);
  try {
    await formGameMatches(idle.tx, ports, rules);
    expect(idle.passes()).toBe(0);
    expect(idle.statements.length).toBeLessThanOrEqual(1);
  } finally {
    await idle.db.disconnect();
  }
});

test('a formation pass runs only for the pools that have people waiting', async () => {
  const waiting = await recordingTx([
    opponentPoolSignature('5+0', rules),
    opponentPoolSignature('second/3+0', rules),
  ]);
  try {
    await formGameMatches(waiting.tx, ports, rules);
    expect(waiting.passes()).toBe(2);
  } finally {
    await waiting.db.disconnect();
  }
});

// regression: match-formation-redundant-round-trips
test('accepting a pair reads its histories once and inserts both player pointers together', async () => {
  const pass = await recordingTx([]);
  try {
    await acceptGameMatch(
      pass.tx,
      {
        matchId: 'accepted-pair',
        participants: ['alice', 'bob'].map((ownerId) => ({
          id: ownerId,
          ownerId,
          joinedAtMs: ports.nowMs,
          data: { 'chess/time-control': '5+0' },
          metadata: null,
        })),
      },
      { ...ports, tieBreak: () => true },
      rules
    );
    const histories = pass.statements.filter(
      (query) =>
        query.includes('FROM chess_multiplayer_games') &&
        !query.includes('match_id =')
    );
    expect(histories).toHaveLength(1);
    expect(
      pass.statements.filter((query) =>
        query.includes('INSERT INTO chess_multiplayer_players')
      )
    ).toHaveLength(1);
    expect(
      pass.statements.filter((query) =>
        query.includes('INSERT INTO chess_opponent_searches')
      )
    ).toHaveLength(1);
    expect(
      pass.statements.filter((query) =>
        query.includes('SELECT w.id, w.data, w.metadata')
      )
    ).toHaveLength(0);
  } finally {
    await pass.db.disconnect();
  }
});
