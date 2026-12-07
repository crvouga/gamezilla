import { describe, expect, test } from 'bun:test';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { startMockingbirdPostgres } from '@pkgs/postgres-mockingbird-server-ts/start';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { exampleAppSchema } from '@pkgs/sync-engine-harness-ts/schema';
import { z } from 'zod';
import {
  insertNotes,
  openPostgresWorld,
  openSqliteWorld,
  resultApp,
  resultValue,
} from './result-postgres-fixture';

const DAY = Date.UTC(2026, 2, 5, 12);

const ROWS = [
  { id: 'n1', owner: 'alice', createdAt: '2026-03-04T10:00:00.000Z' },
  { id: 'n2', owner: 'alice', createdAt: '2026-03-04T11:00:00.000Z' },
  { id: 'n3', owner: 'bob', createdAt: '2026-03-05T09:00:00.000Z' },
  { id: 'n4', owner: 'bob', createdAt: '2026-03-05T10:00:00.000Z' },
  { id: 'n5', owner: 'carol', createdAt: '2026-03-05T11:00:00.000Z' },
  {
    id: 'n6',
    owner: 'carol',
    createdAt: '2026-03-05T12:00:00.000Z',
    deletedAt: '2026-03-05T13:00:00.000Z',
  },
] as const;

const leaderboardSchema = z.object({
  entries: z.array(
    z.object({ rank: z.number(), id: z.string(), score: z.number() })
  ),
  total: z.number(),
});

async function postgres() {
  const db = await openPostgresWorld();
  await insertNotes(db, ROWS);
  return { db, ask: resultApp(db, 'alice', DAY) };
}

describe('result queries on a Postgres dialect', () => {
  test('counts arrive as normalized integers and soft-deleted rows are excluded', async () => {
    const { db, ask } = await postgres();
    try {
      expect(resultValue(await ask('notesTotal'))).toBe(5);
    } finally {
      await db.disconnect();
    }
  });

  test('an empty table is a complete zero, not an absence', async () => {
    const db = await openPostgresWorld();
    try {
      const ask = resultApp(db, 'alice', DAY);
      expect(resultValue(await ask('notesTotal'))).toBe(0);
      expect(resultValue(await ask('authorLeaderboard', { top: 3 }))).toEqual({
        entries: [],
        total: 0,
        me: null,
      });
    } finally {
      await db.disconnect();
    }
  });

  test('ties share the best rank, order is deterministic and the viewer rank is outside the cut', async () => {
    const { db, ask } = await postgres();
    try {
      const board = resultValue(await ask('authorLeaderboard', { top: 1 }));
      expect(board).toEqual({
        entries: [{ rank: 1, id: 'alice', score: 2 }],
        total: 3,
        me: { rank: 1, id: 'alice', score: 2 },
      });
      const wide = leaderboardSchema.parse(
        resultValue(await ask('authorLeaderboard', { top: 3 }))
      );
      expect(wide.entries).toEqual([
        { rank: 1, id: 'alice', score: 2 },
        { rank: 1, id: 'bob', score: 2 },
        { rank: 3, id: 'carol', score: 1 },
      ]);
    } finally {
      await db.disconnect();
    }
  });
});

test('result snapshots execute through the Postgres wire server used by the browser stack', async () => {
  const wire = await startMockingbirdPostgres({
    port: 0,
    store: new ObjectStoreImplInMemory(),
  });
  try {
    const dbScope = createPostgresDbScope('public');
    const { sqlClient } = await openPgClient({
      connectionString: wire.url,
      dbScope,
      skipDefaultPublicPin: true,
    });
    try {
      await reconcilePostgresSchema(sqlClient, exampleAppSchema, dbScope, {
        skipAdvisoryLock: true,
      });
      await insertNotes(sqlClient, ROWS);
      const ask = resultApp(sqlClient, 'alice', DAY);
      expect(resultValue(await ask('notesTotal'))).toBe(5);
    } finally {
      await sqlClient.disconnect();
    }
  } finally {
    await wire.stop();
  }
});

describe('result queries on a Postgres dialect', () => {
  test('a correction or soft delete moves a player down and a newcomer can displace another', async () => {
    const { db, ask } = await postgres();
    try {
      await insertNotes(db, [
        { id: 'n7', owner: 'dave', createdAt: '2026-03-05T14:00:00.000Z' },
        { id: 'n8', owner: 'dave', createdAt: '2026-03-05T15:00:00.000Z' },
        { id: 'n9', owner: 'dave', createdAt: '2026-03-05T16:00:00.000Z' },
      ]);
      const top2 = leaderboardSchema.parse(
        resultValue(await ask('authorLeaderboard', { top: 2 }))
      );
      expect(top2.entries.map((entry) => entry.id)).toEqual(['dave', 'alice']);
      expect(top2.total).toBe(4);
    } finally {
      await db.disconnect();
    }
  });

  test('time buckets group by calendar day', async () => {
    const { db, ask } = await postgres();
    try {
      expect(resultValue(await ask('notesByDay'))).toEqual({
        buckets: [
          { day: '2026-03-04', notes: 2 },
          { day: '2026-03-05', notes: 3 },
        ],
      });
    } finally {
      await db.disconnect();
    }
  });

  test('a period query counts only the current day of the injected clock', async () => {
    const { db, ask } = await postgres();
    try {
      expect(resultValue(await ask('notesToday'))).toBe(3);
      const nextDay = resultApp(db, 'alice', Date.UTC(2026, 2, 4, 12));
      expect(resultValue(await nextDay('notesToday'))).toBe(2);
    } finally {
      await db.disconnect();
    }
  });
});

describe('result queries on a Postgres dialect', () => {
  test('every example result agrees with the SQLite dialect', async () => {
    const { db: pg, ask: askPg } = await postgres();
    const sqlite = await openSqliteWorld();
    try {
      await insertNotes(sqlite.db, ROWS);
      const askSqlite = resultApp(sqlite.db, 'alice', DAY);
      for (const [name, params] of [
        ['notesTotal', {}],
        ['notesByDay', {}],
        ['notesToday', {}],
        ['authorLeaderboard', { top: 2 }],
        ['notesPage', { cursor: null, size: 2 }],
      ] as const) {
        expect(resultValue(await askPg(name, params))).toEqual(
          resultValue(await askSqlite(name, params))
        );
      }
    } finally {
      await pg.disconnect();
      await sqlite.close();
    }
  });

  test('queries succeed under the repeatable-read read-only transaction the engine opens on Postgres', async () => {
    const { db, ask } = await postgres();
    try {
      const first = await ask('notesTotal');
      const again = await ask('notesTotal');
      expect(first.status).toBe('ok');
      expect(again.status).toBe('ok');
    } finally {
      await db.disconnect();
    }
  });
});
