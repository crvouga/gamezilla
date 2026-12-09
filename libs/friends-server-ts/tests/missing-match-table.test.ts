import { expect, test } from 'bun:test';
import {
  isMissingRelation,
  rowsOrEmpty,
} from '@libs/friends-server-ts/missing-relation';
import { recommendedFriendsRunner } from '@libs/friends-server-ts/recommended-friends-runner';
import { userActivityFeedRunner } from '@libs/friends-server-ts/social-activity-runners';
import { userProfileViewRunner } from '@libs/friends-server-ts/social-profile-runners';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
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

const STAMP = '2026-10-01T00:00:00.000Z';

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

const SOCIAL_TABLES = [
  ...FRIENDS_TABLES,
  ...PROFILE_TABLES,
  spaces,
  spacesUsers,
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
      now: () => new Date(STAMP),
    },
  };
}

async function insertProfile(db: SqlClient, id: string): Promise<void> {
  await db.run(sql`
    INSERT INTO profile (id, username, username_norm, created_at, updated_at)
    VALUES (${id}, ${id}, ${id}, ${STAMP}, ${STAMP})
  `);
}

async function insertFinishedGame(db: SqlClient): Promise<void> {
  await db.run(sql`
    CREATE TABLE chess_multiplayer_games (
      id TEXT PRIMARY KEY,
      outcome TEXT,
      white_id TEXT,
      black_id TEXT,
      red_id TEXT,
      blue_id TEXT,
      created_at TEXT,
      deleted_at TEXT
    )
  `);
  await db.run(sql`
    INSERT INTO chess_multiplayer_games (
      id, outcome, white_id, black_id, red_id, blue_id, created_at, deleted_at
    ) VALUES (
      ${'game-1'}, ${'white'}, ${'alice'}, ${'bob'}, ${null}, ${null},
      ${STAMP}, ${null}
    )
  `);
}

test('a missing match relation is recognized and other errors are not', () => {
  expect(
    isMissingRelation(
      new Error('relation "chess_multiplayer_games" does not exist')
    )
  ).toBe(true);
  expect(
    isMissingRelation(new Error('no such table: chess_multiplayer_games'))
  ).toBe(true);
  expect(isMissingRelation(new Error('syntax error'))).toBe(false);
});

test('rowsOrEmpty rethrows an error that is not a missing relation', async () => {
  const db = await openConformanceDb([...FRIENDS_TABLES]);
  await expect(
    rowsOrEmpty(
      ctx(db, 'alice').db,
      sql`SELECT * FROM friends_friendships WHERE`
    )
  ).rejects.toThrow();
});

test('a profile view still fails when the friends table is missing', async () => {
  const db = await openConformanceDb([...PROFILE_TABLES]);
  await insertProfile(db, 'alice');
  await expect(
    userProfileViewRunner.run(ctx(db, 'alice'), { userId: 'alice' })
  ).rejects.toThrow(/no such table/);
});

test('profile, activity, and recommendations stay readable without the match table', async () => {
  const db = await openConformanceDb(SOCIAL_TABLES);
  await insertProfile(db, 'alice');
  await insertProfile(db, 'bob');
  const profile = plain(
    await userProfileViewRunner.run(ctx(db, 'alice'), {
      userId: 'bob',
    })
  );
  expect(profile.matchesCount).toBe(0);
  expect(profile.winsCount).toBe(0);
  expect(profile.username).toBe('bob');
  const activity = plain(
    await userActivityFeedRunner.run(ctx(db, 'alice'), {
      userId: 'bob',
    })
  );
  expect(activity.restricted).toBe(false);
  expect(activity.items.filter((item) => item.kind === 'match')).toEqual([]);
  const recommended = plain(
    await recommendedFriendsRunner.run(ctx(db, 'alice'), {
      limit: 8,
    })
  );
  expect(recommended.recommendations.map((item) => item.userId)).toEqual([
    'bob',
  ]);
  expect(
    recommended.recommendations[0]?.reasons.some(
      (reason) => reason.code === 'played_together'
    )
  ).toBe(false);
});

test('a recorded match still counts when the match table exists', async () => {
  const db = await openConformanceDb(SOCIAL_TABLES);
  await insertProfile(db, 'alice');
  await insertProfile(db, 'bob');
  await insertFinishedGame(db);
  const profile = plain(
    await userProfileViewRunner.run(ctx(db, 'alice'), {
      userId: 'bob',
    })
  );
  expect(profile.matchesCount).toBe(1);
  expect(profile.winsCount).toBe(0);
  const activity = plain(
    await userActivityFeedRunner.run(ctx(db, 'bob'), {
      userId: 'bob',
    })
  );
  expect(activity.items.map((item) => item.kind)).toContain('match');
  expect(
    activity.items.find((item) => item.kind === 'match')?.matchResult
  ).toBe('lost');
  const recommended = plain(
    await recommendedFriendsRunner.run(ctx(db, 'alice'), {
      limit: 8,
    })
  );
  expect(
    recommended.recommendations[0]?.reasons.some(
      (reason) => reason.code === 'played_together'
    )
  ).toBe(true);
});

test('recommended friends counts mutual friends and shared spaces only for candidate profiles without UNION sorts', async () => {
  const db = await openConformanceDb(SOCIAL_TABLES);
  await insertProfile(db, 'alice');
  await insertProfile(db, 'bob');
  await insertProfile(db, 'carol');
  await db.run(sql`
    INSERT INTO friends_friendships (id, user_low, user_high, created_at, updated_at)
    VALUES
      (${'alice:bob'}, ${'alice'}, ${'bob'}, ${STAMP}, ${STAMP}),
      (${'bob:carol'}, ${'bob'}, ${'carol'}, ${STAMP}, ${STAMP})
  `);
  await db.run(sql`
    INSERT INTO spaces (id, title, host_id, created_at, updated_at)
    VALUES (${'space-1'}, ${'Chess'}, ${'alice'}, ${STAMP}, ${STAMP})
  `);
  await db.run(sql`
    INSERT INTO spaces_users (id, space_id, user_id, joined, created_at, updated_at)
    VALUES
      (${'su-1'}, ${'space-1'}, ${'alice'}, ${true}, ${STAMP}, ${STAMP}),
      (${'su-2'}, ${'space-1'}, ${'carol'}, ${true}, ${STAMP}, ${STAMP})
  `);
  const executedSql: string[] = [];
  const baseCtx = ctx(db, 'alice');
  const spyingCtx: QueryCtx = {
    ...baseCtx,
    db: {
      query(statement) {
        executedSql.push(statement.strings.join('?'));
        return baseCtx.db.query(statement);
      },
    },
  };
  const recommended = plain(
    await recommendedFriendsRunner.run(spyingCtx, { limit: 8 })
  );
  expect(recommended.recommendations.map((item) => item.userId)).toEqual([
    'carol',
  ]);
  expect(recommended.recommendations[0]?.mutualFriendsCount).toBe(1);
  expect(
    recommended.recommendations[0]?.reasons.map((reason) => reason.code)
  ).toContain('shared_space');
  const candidateQuery = executedSql.find((text) =>
    text.includes('candidate_profiles')
  );
  expect(candidateQuery).toBeDefined();
  expect(candidateQuery).not.toMatch(/\bUNION\s+SELECT\b/);
  expect(candidateQuery).toContain(
    'INNER JOIN candidate_profiles AS cp ON cp.id = f.user_high'
  );
  expect(candidateQuery).toContain(
    'INNER JOIN candidate_profiles AS cp ON cp.id = su2.user_id'
  );
});
