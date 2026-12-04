import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import type { ConcurrentDriver } from '@pkgs/sql-client-root-harness-ts/open-concurrent-postgres';
import { openConcurrentPostgres } from '@pkgs/sql-client-root-harness-ts/open-concurrent-postgres';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createSyncApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import {
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';

const AT = '2026-10-01T12:00:00.000Z';

function overlapProfileReads(db: SqlClient): SqlClient {
  let reads = 0;
  let release: () => void = () => undefined;
  const bothRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: (q) => db.query(q),
    run: (q) => db.run(q),
    prepare: (q) => db.prepare(q),
    transaction: (body) =>
      db.transaction((tx) =>
        body({
          connect: () => tx.connect(),
          disconnect: () => Promise.resolve(),
          prepare: (q) => tx.prepare(q),
          run: (q) => tx.run(q),
          transaction: (nested) => nested(tx),
          query: async (q) => {
            const rows = await tx.query(q);
            if (
              reads < 2 &&
              /SELECT rating, rating_deviation, volatility_micros/.test(q.sql)
            ) {
              reads++;
              if (reads === 2) release();
              await bothRead;
            }
            return rows;
          },
        })
      ),
  };
}

type ConcurrentPostgres = Awaited<ReturnType<typeof openConcurrentPostgres>>;

async function reconcileSchemas({
  admin,
  dbScope,
}: ConcurrentPostgres): Promise<void> {
  await reconcilePostgresSchema(admin, syncEngineServerSchema, dbScope);
  await reconcilePostgresSchema(
    admin,
    registerTables(
      uniqueTables([...BILLING_TABLES, ...GAME_PUZZLE_SUB.tables])
    ),
    dbScope
  );
}

async function seedProfile(db: SqlClient, profileId: string): Promise<void> {
  await db.run(sql`
    INSERT INTO chess_puzzle_profiles (id, owner_id, rating, rating_deviation,
      volatility_micros, created_at, updated_at, deleted_at)
    VALUES (${profileId}, ${'alice'}, ${1500}, ${350}, ${60000}, ${AT}, ${AT}, ${null})
  `);
}

async function openSyncApp(overlap: SqlClient) {
  let id = 0;
  return createSyncApp({
    resolveAuth: async () => ({
      actorId: 'alice',
      deviceId: 'phone',
      accountId: 'alice',
      isAnon: false,
    }),
    getSql: () => overlap,
    queries: {},
    mutations: mutationRegistry([...(await GAME_PUZZLE_SUB.mutations())]),
    now: () => Date.parse(AT),
    createId: () => `server-${++id}`,
  });
}

function ratingBody(puzzle: string): string {
  return JSON.stringify({
    mutations: [
      {
        id: `finish-${puzzle}`,
        name: 'ratePuzzleAttempt',
        clientId: `device-${puzzle}`,
        seq: 1,
        createdAt: AT,
        originTraceparent: null,
        args: JSON.stringify({
          ownerId: 'alice',
          attemptKey: `attempt-${puzzle}`,
          solveIdx: 1,
          puzzleId: puzzle,
          puzzleRating: 1500,
          puzzleRatingDeviation: 80,
          outcome: 'solved',
          scorePermille: 1000,
        }),
      },
    ],
  });
}

export async function openConcurrentHost(
  driver: ConcurrentDriver,
  profileId: string
) {
  const postgres = await openConcurrentPostgres(driver);
  try {
    await reconcileSchemas(postgres);
    await seedProfile(postgres.db, profileId);
    const overlap = overlapProfileReads(postgres.db);
    const app = await openSyncApp(overlap);
    const send = (puzzle: string) =>
      app.request('http://test/mutations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
        },
        body: ratingBody(puzzle),
      });
    return {
      db: postgres.db,
      send,
      async [Symbol.asyncDispose]() {
        await postgres[Symbol.asyncDispose]();
      },
    };
  } catch (error) {
    await postgres[Symbol.asyncDispose]();
    throw error;
  }
}
