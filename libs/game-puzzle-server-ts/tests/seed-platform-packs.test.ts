import { expect, setDefaultTimeout, test } from 'bun:test';
import { SeedPlatformPacks } from '@libs/game-puzzle-server-ts/seed-platform-packs';
import { platformEditions } from '@libs/game-puzzle-shared-ts/bundled-content';
import {
  PLATFORM_PACK_LIMIT,
  puzzleContentPlatformPacks,
  puzzleContentPublished,
} from '@libs/game-puzzle-shared-ts/content-queries';
import { PUBLISHED_PAGE_START } from '@libs/game-puzzle-shared-ts/content-query-scope';
import { CONTENT_TABLES } from '@libs/game-puzzle-shared-ts/content-tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql, { type Sql } from '@pkgs/sql-root-shared-ts/sql';
import { syncEngineTopicSeq } from '@pkgs/sync-engine-shared-ts/tables';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';

// Every test opens a fresh schema on the portable SQLite client, which a busy
// host takes several seconds to build.
setDefaultTimeout(60_000);

const puzzle = (id: string, definition: string, witness: string[]) => ({
  id,
  title: `Puzzle ${id}`,
  description: '',
  difficulty: 'Gentle',
  definition,
  witness,
});

/** Two packs, so catalog order is observable. */
function packs(first = 'pile:2:white'): readonly BundledPuzzlePack[] {
  return [
    {
      id: 'alpha',
      title: 'Alpha',
      description: 'First.',
      puzzles: [
        puzzle('a1', first, ['take2']),
        puzzle('a2', 'pile:3:white', ['take1', 'take2']),
      ],
    },
    {
      id: 'beta',
      title: 'Beta',
      description: 'Second.',
      puzzles: [puzzle('b1', 'pile:1:white', ['take1'])],
    },
  ];
}

const SET = (list: readonly BundledPuzzlePack[]) => [
  { gameId: 'pile', rulesVersion: 1, packs: list },
];

async function withDb(run: (db: SqlClient) => Promise<void>): Promise<void> {
  const db = SqlClientImplMockingbirdSqlite.open();
  try {
    await db.connect();
    await reconcileSqliteSchema(
      db,
      registerTables([...CONTENT_TABLES, syncEngineTopicSeq]),
      { ownership: 'declared-only' }
    );
    await run(db);
  } finally {
    await db.disconnect();
  }
}

function seeder(db: SqlClient, at = 0) {
  return new SeedPlatformPacks(db, {
    clock: { now: () => at },
    logger: createNoopLogger(),
    pubsub: null,
  });
}

async function counts(db: SqlClient): Promise<Record<string, number>> {
  const count = async (statement: Sql<{ n: number }>) =>
    Number((await db.query(statement))[0]?.n);
  return {
    puzzle_content_documents: await count(
      sql<{ n: number }>`SELECT COUNT(*) AS n FROM puzzle_content_documents`
    ),
    puzzle_content_revisions: await count(
      sql<{ n: number }>`SELECT COUNT(*) AS n FROM puzzle_content_revisions`
    ),
    puzzle_content_publications: await count(
      sql<{ n: number }>`SELECT COUNT(*) AS n FROM puzzle_content_publications`
    ),
    puzzle_content_pack_items: await count(
      sql<{ n: number }>`SELECT COUNT(*) AS n FROM puzzle_content_pack_items`
    ),
  };
}

const query = (db: SqlClient) => ({
  query: (q: Sql<unknown>) => db.query(q as Sql<QueryRow>),
});
const env = {
  actorId: 'bob',
  deviceId: 'bob-phone',
  accountId: null,
  isAnon: true,
  now: () => new Date(0),
  createId: () => 'unused',
};

test('the first run writes every document, revision, publication and pack item', async () => {
  await withDb(async (db) => {
    const list = packs();
    const editions = platformEditions('pile', { rulesVersion: 1 }, list);
    const summary = await seeder(db).run(SET(list));
    expect(summary).toEqual([
      { gameId: 'pile', packs: 2, puzzles: 3, replaced: 0 },
    ]);
    expect(await counts(db)).toEqual({
      puzzle_content_documents: editions.documents.length,
      puzzle_content_revisions: editions.revisions.length,
      puzzle_content_publications: editions.documents.length,
      puzzle_content_pack_items: 3,
    });
    expect(editions.documents).toHaveLength(5);
  });
});

test('running again writes nothing', async () => {
  await withDb(async (db) => {
    await seeder(db).run(SET(packs()));
    const before = await counts(db);
    const stored = await db.query(
      sql<QueryRow>`SELECT id, updated_at FROM puzzle_content_documents ORDER BY id`
    );
    const summary = await seeder(db, 60_000).run(SET(packs()));
    expect(summary).toEqual([
      { gameId: 'pile', packs: 0, puzzles: 0, replaced: 0 },
    ]);
    expect(await counts(db)).toEqual(before);
    expect(
      await db.query(
        sql<QueryRow>`SELECT id, updated_at FROM puzzle_content_documents ORDER BY id`
      )
    ).toEqual(stored);
  });
});

test('a changed puzzle moves its head to the new revision and keeps the old one', async () => {
  await withDb(async (db) => {
    await seeder(db).run(SET(packs()));
    const old = platformEditions('pile', { rulesVersion: 1 }, packs());
    const oldRevision = old.revisions.find((r) => r.title === 'Puzzle a1');
    const oldPack = old.revisions.find((r) => r.title === 'Alpha');
    const summary = await seeder(db, 60_000).run(SET(packs('pile:4:white')));
    // The edited puzzle and the pack that lists it; Beta is untouched.
    expect(summary).toEqual([
      { gameId: 'pile', packs: 1, puzzles: 1, replaced: 2 },
    ]);
    const head = await db.query(sql<QueryRow>`
      SELECT d.published_revision_id AS head, d.publication_count AS count,
        r.edition AS edition, r.definition AS definition
      FROM puzzle_content_documents d
      JOIN puzzle_content_revisions r ON r.id = d.published_revision_id
      WHERE d.id = ${'bundled:pile:a1'}`);
    expect(head).toHaveLength(1);
    expect(head[0]?.['head']).not.toBe(oldRevision?.id);
    expect(head[0]?.['count']).toBe(2);
    expect(head[0]?.['edition']).toBe(2);
    expect(head[0]?.['definition']).toBe('pile:4:white');
    const kept = await db.query(
      sql<QueryRow>`SELECT id FROM puzzle_content_revisions WHERE id IN (${oldRevision?.id}, ${oldPack?.id})`
    );
    expect(kept).toHaveLength(2);
    const publication = await db.query(
      sql<QueryRow>`SELECT published_revision_id FROM puzzle_content_publications WHERE id = ${'bundled:pile:a1'}`
    );
    expect(publication[0]?.['published_revision_id']).toBe(head[0]?.['head']);
  });
});

test('the platform packs query returns the packs in catalog order with their revisions', async () => {
  await withDb(async (db) => {
    await seeder(db).run(SET(packs()));
    const result = await puzzleContentPlatformPacks.run(
      { db: query(db), env },
      { gameId: 'pile' }
    );
    const publications = result['puzzle_content_publications'] ?? [];
    expect(publications.map((row) => row['id'])).toEqual([
      'bundled:pile:alpha',
      'bundled:pile:beta',
    ]);
    const revisions = result['puzzle_content_revisions'] ?? [];
    expect(revisions.map((row) => row['id']).sort()).toEqual(
      publications.map((row) => String(row['published_revision_id'])).sort()
    );
    expect(revisions.every((row) => row['kind'] === 'pack')).toBe(true);
    const other = await puzzleContentPlatformPacks.run(
      { db: query(db), env },
      { gameId: 'unrelated' }
    );
    expect(other['puzzle_content_publications']).toEqual([]);
  });
});

test('a pack appended later lists after the packs already published', async () => {
  await withDb(async (db) => {
    const [alpha, beta] = packs();
    if (alpha === undefined || beta === undefined) throw new Error('packs');
    await seeder(db).run(SET([alpha]));
    await seeder(db, 60_000).run(SET([alpha, beta]));
    const result = await puzzleContentPlatformPacks.run(
      { db: query(db), env },
      { gameId: 'pile' }
    );
    expect(
      (result['puzzle_content_publications'] ?? []).map((row) => row['id'])
    ).toEqual(['bundled:pile:alpha', 'bundled:pile:beta']);
  });
});

test('Browse does not list the platform packs', async () => {
  await withDb(async (db) => {
    await seeder(db).run(SET(packs()));
    const at = '2026-10-23T00:00:00.000Z';
    await db.run(sql`INSERT INTO puzzle_content_publications
      (id, owner_id, game_id, kind, published_revision_id, publication_count, status, published_at, created_at, updated_at, deleted_at)
      VALUES (${'mine'}, ${'alice'}, ${'pile'}, ${'puzzle'}, ${'mine-1'}, ${1}, ${'published'}, ${at}, ${at}, ${at}, ${null})`);
    const result = await puzzleContentPublished.run(
      { db: query(db), env },
      { gameId: 'pile', ...PUBLISHED_PAGE_START }
    );
    expect(
      (result['puzzle_content_publications'] ?? []).map((row) => row['id'])
    ).toEqual(['mine']);
  });
});

test('more packs than a library lists are refused before anything is written', async () => {
  await withDb(async (db) => {
    const [alpha] = packs();
    if (alpha === undefined) throw new Error('packs');
    const many = Array.from(
      { length: PLATFORM_PACK_LIMIT + 1 },
      (_, index) => ({ ...alpha, id: `pack-${String(index)}` })
    );
    await expect(seeder(db).run(SET(many))).rejects.toThrow(
      `exceed the ${String(PLATFORM_PACK_LIMIT)}`
    );
    expect(Object.values(await counts(db)).every((n) => n === 0)).toBe(true);
  });
});
