import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { userActivityFeedRunner } from '@libs/friends-server-ts/social-activity-runners';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  type ComputedResult,
  isComputedResult,
} from '@pkgs/sync-engine-shared-ts/result-query';

const spaces = defineTable({
  domain: 'spaces',
  name: 'spaces',
  columns: { title: 'text', host_id: 'text' },
});

const spacesUsers = defineTable({
  domain: 'spaces',
  name: 'spaces_users',
  columns: {
    space_id: 'text',
    user_id: 'text',
    joined: { type: 'boolean', backfill: { sql: 'TRUE' } },
  },
});

const gameLessonCompletions = defineTable({
  domain: 'game',
  name: 'game_lesson_completions',
  columns: {
    owner_id: 'text',
    game_id: 'text',
    lesson_id: 'text',
  },
});

const puzzleContentRevisions = defineTable({
  domain: 'puzzle_content',
  name: 'puzzle_content_revisions',
  columns: {
    document_id: 'text',
    owner_id: 'text',
    game_id: 'text',
    kind: 'text',
    title: 'text',
  },
});

const puzzleContentCompletions = defineTable({
  domain: 'puzzle_content',
  name: 'puzzle_content_completions',
  columns: {
    owner_id: 'text',
    puzzle_id: 'text',
    puzzle_revision_id: 'text',
  },
});

const puzzleContentPublications = defineTable({
  domain: 'puzzle_content',
  name: 'puzzle_content_publications',
  columns: {
    owner_id: 'text',
    game_id: 'text',
    kind: 'text',
    published_revision_id: 'text',
    status: 'text',
    published_at: 'timestamp',
  },
});

const ALL_TABLES = [
  ...BILLING_TABLES,
  ...FRIENDS_TABLES,
  ...PROFILE_TABLES,
  spaces,
  spacesUsers,
  gameLessonCompletions,
  puzzleContentRevisions,
  puzzleContentCompletions,
  puzzleContentPublications,
];

function plain<R>(output: R | ComputedResult<R>): R {
  return isComputedResult(output) ? output.value : output;
}

function rowStatement(statement: Sql<unknown>): Sql<Record<string, unknown>> {
  return new Sql<Record<string, unknown>>(statement.strings, statement.values);
}

function ctx(db: SqlClient, actorId: string): QueryCtx {
  return {
    db: { query: (statement) => db.query(rowStatement(statement)) },
    env: {
      actorId,
      deviceId: `${actorId}-device`,
      accountId: actorId,
      isAnon: false,
      now: () => new Date('2026-10-10T00:00:00.000Z'),
    },
  };
}

async function seedProfiles(db: SqlClient): Promise<void> {
  await db.run(sql`
    INSERT INTO profile (id, username, username_norm, created_at, updated_at)
    VALUES ('alice', 'alice', 'alice', '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO profile (id, username, username_norm, created_at, updated_at)
    VALUES ('bob', 'bob', 'bob', '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')
  `);
}

async function seedSoloActivities(db: SqlClient): Promise<void> {
  await db.run(sql`
    CREATE TABLE chess_puzzle_rating_events (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      puzzle_id TEXT,
      puzzle_rating INTEGER,
      outcome TEXT,
      at TEXT,
      created_at TEXT,
      updated_at TEXT,
      deleted_at TEXT
    )
  `);
  await db.run(sql`
    INSERT INTO game_lesson_completions (id, owner_id, game_id, lesson_id, created_at, updated_at)
    VALUES ('alice:tactics:develop-a-knight', 'alice', 'tactics', 'develop-a-knight', '2026-10-02T00:00:00.000Z', '2026-10-02T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO puzzle_content_revisions (id, document_id, owner_id, game_id, kind, title, created_at, updated_at)
    VALUES ('rev-1', 'doc-1', 'bob', 'box-pusher', 'puzzle', 'Warehouse One', '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO puzzle_content_completions (id, owner_id, puzzle_id, puzzle_revision_id, created_at, updated_at)
    VALUES ('comp-1', 'alice', 'doc-1', 'rev-1', '2026-10-03T00:00:00.000Z', '2026-10-03T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO chess_puzzle_rating_events (id, owner_id, puzzle_id, puzzle_rating, outcome, at, created_at, updated_at, deleted_at)
    VALUES ('cp-solved', 'alice', 'puz-1', 1450, 'solved', '2026-10-04T00:00:00.000Z', '2026-10-04T00:00:00.000Z', '2026-10-04T00:00:00.000Z', NULL)
  `);
  await db.run(sql`
    INSERT INTO chess_puzzle_rating_events (id, owner_id, puzzle_id, puzzle_rating, outcome, at, created_at, updated_at, deleted_at)
    VALUES ('cp-failed', 'alice', 'puz-2', 1500, 'failed', '2026-10-04T01:00:00.000Z', '2026-10-04T01:00:00.000Z', '2026-10-04T01:00:00.000Z', NULL)
  `);
  await db.run(sql`
    INSERT INTO puzzle_content_revisions (id, document_id, owner_id, game_id, kind, title, created_at, updated_at)
    VALUES ('rev-pub', 'doc-pub', 'alice', 'box-pusher', 'puzzle', 'My Box Trap', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO puzzle_content_publications (id, owner_id, game_id, kind, published_revision_id, status, published_at, created_at, updated_at)
    VALUES ('pub-1', 'alice', 'box-pusher', 'puzzle', 'rev-pub', 'published', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z')
  `);
}

async function seedSpaceActivities(db: SqlClient): Promise<void> {
  await db.run(sql`
    INSERT INTO spaces (id, title, host_id, created_at, updated_at)
    VALUES ('sp-hosted', 'Alice Room', 'alice', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces_users (id, space_id, user_id, joined, created_at, updated_at)
    VALUES ('su-hosted', 'sp-hosted', 'alice', ${true}, '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces (id, title, host_id, created_at, updated_at)
    VALUES ('sp-bob', 'Bob Club', 'bob', '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces_users (id, space_id, user_id, joined, created_at, updated_at)
    VALUES ('su-bob', 'sp-bob', 'alice', ${true}, '2026-10-07T00:00:00.000Z', '2026-10-07T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces (id, title, host_id, created_at, updated_at)
    VALUES ('sp-invite', 'Invite Only', 'bob', '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces_users (id, space_id, user_id, joined, created_at, updated_at)
    VALUES ('su-invite', 'sp-invite', 'alice', ${false}, '2026-10-08T00:00:00.000Z', '2026-10-08T00:00:00.000Z')
  `);
}

test('activity feed includes join date, single-player lessons, puzzles, publications, and joined spaces', async () => {
  const db = await openConformanceDb(ALL_TABLES);
  await seedProfiles(db);
  await seedSoloActivities(db);
  await seedSpaceActivities(db);

  const feed = plain(
    await userActivityFeedRunner.run(ctx(db, 'alice'), { userId: 'alice' })
  );
  expect(feed.restricted).toBe(false);
  expect(feed.items.map((item) => item.kind)).toEqual([
    'space_joined',
    'space',
    'publication',
    'puzzle',
    'puzzle',
    'lesson',
    'joined',
  ]);
  expect(feed.items[0]?.spaceId).toBe('sp-bob');
  expect(storedText(feed.items[0]?.spaceTitle)).toBe('Bob Club');
  expect(feed.items[2]?.gameId).toBe('box-pusher');
  expect(storedText(feed.items[2]?.puzzleTitle)).toBe('My Box Trap');
  expect(feed.items[3]?.id).toBe('chess_puzzle:cp-solved');
  expect(feed.items[4]?.gameId).toBe('box-pusher');
  expect(storedText(feed.items[4]?.puzzleTitle)).toBe('Warehouse One');
  expect(feed.items[5]?.gameId).toBe('tactics');
  expect(feed.items[5]?.lessonId).toBe('develop-a-knight');
  expect(feed.items[6]?.createdAt).toBe('2026-09-01T00:00:00.000Z');
});

test('puzzle activity remains visible without the lesson table', async () => {
  const db = await openConformanceDb(ALL_TABLES);
  await seedProfiles(db);
  await seedSoloActivities(db);
  await db.run(sql`DROP TABLE game_lesson_completions`);

  const feed = plain(
    await userActivityFeedRunner.run(ctx(db, 'bob'), { userId: 'alice' })
  );
  expect(feed.restricted).toBe(false);
  expect(feed.items.map((item) => item.id)).toEqual([
    'publication:pub-1',
    'chess_puzzle:cp-solved',
    'puzzle:comp-1',
    'joined:alice',
  ]);
});

test('joined spaces respect presence visibility while single-player activities remain visible', async () => {
  const db = await openConformanceDb(ALL_TABLES);
  await seedProfiles(db);
  await db.run(sql`
    INSERT INTO profile_privacy_settings (id, owner_id, presence_visibility, created_at, updated_at)
    VALUES ('priv-alice', 'alice', 'nobody', '2026-09-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces (id, title, host_id, created_at, updated_at)
    VALUES ('sp-bob', 'Bob Club', 'bob', '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO spaces_users (id, space_id, user_id, joined, created_at, updated_at)
    VALUES ('su-bob', 'sp-bob', 'alice', ${true}, '2026-10-07T00:00:00.000Z', '2026-10-07T00:00:00.000Z')
  `);
  await db.run(sql`
    INSERT INTO game_lesson_completions (id, owner_id, game_id, lesson_id, created_at, updated_at)
    VALUES ('alice:tactics:opening', 'alice', 'tactics', 'opening', '2026-10-02T00:00:00.000Z', '2026-10-02T00:00:00.000Z')
  `);

  const feed = plain(
    await userActivityFeedRunner.run(ctx(db, 'bob'), { userId: 'alice' })
  );
  expect(feed.restricted).toBe(false);
  expect(feed.items.map((item) => item.kind)).toEqual(['lesson', 'joined']);
});
