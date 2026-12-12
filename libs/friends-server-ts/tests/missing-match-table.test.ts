import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import {
  isMissingRelation,
  rowsOrEmpty,
} from '@libs/friends-server-ts/missing-relation';
import { recommendedFriendsRunner } from '@libs/friends-server-ts/recommended-friends-runner';
import { userActivityFeedRunner } from '@libs/friends-server-ts/social-activity-runners';
import { userProfileViewRunner } from '@libs/friends-server-ts/social-profile-runners';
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
  ...BILLING_TABLES,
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

async function openDeletedBobProfile(): Promise<SqlClient> {
  const db = await openConformanceDb(SOCIAL_TABLES);
  await insertProfile(db, 'bob');
  await db.run(sql`UPDATE profile SET deleted_at = ${STAMP} WHERE id = 'bob'`);
  await db.run(sql`
    INSERT INTO profile_details (
      id, owner_id, city, country, latitude_micros, longitude_micros,
      play_style, created_at, updated_at
    ) VALUES
      ('alice-details', 'alice', NULL, NULL, 0, 0, NULL, ${STAMP}, ${STAMP}),
      ('bob-details', 'bob', 'Phoenix', 'US', 0, 1000000, 'social', ${STAMP}, ${STAMP})
  `);
  await db.run(sql`
    INSERT INTO profile_privacy_settings (
      id, owner_id, location_visibility, created_at, updated_at
    ) VALUES ('bob-privacy', 'bob', 'country', ${STAMP}, ${STAMP})
  `);
  return db;
}

function viewBob(db: SqlClient, actorId: string) {
  return userProfileViewRunner
    .run(ctx(db, actorId), { userId: 'bob' })
    .then(plain);
}

test('profile details and privacy are read independently of the profile row', async () => {
  const db = await openDeletedBobProfile();
  const publicView = await viewBob(db, 'alice');
  expect(publicView).toMatchObject({
    username: null,
    joinedAt: null,
    playStyle: 'social',
    distanceKm: 111,
    canViewProfile: true,
  });
  expect(storedText(publicView.locationLabel)).toBe('US');

  await db.run(sql`
    UPDATE profile_privacy_settings SET account_private = TRUE WHERE owner_id = 'bob'
  `);
  expect(await viewBob(db, 'alice')).toMatchObject({
    isPrivateAccount: true,
    canViewProfile: false,
    playStyle: null,
    locationLabel: null,
    distanceKm: null,
    friendsCount: null,
    matchesCount: null,
    winsCount: null,
  });
  const selfView = await viewBob(db, 'bob');
  expect(selfView).toMatchObject({
    isPrivateAccount: true,
    canViewProfile: true,
    playStyle: 'social',
    distanceKm: null,
  });
  expect(storedText(selfView.locationLabel)).toBe('Phoenix, US');
});

test('deleted privacy settings fall back while remaining details stay visible', async () => {
  const db = await openDeletedBobProfile();
  await db.run(sql`
    UPDATE profile_privacy_settings SET account_private = TRUE WHERE owner_id = 'bob'
  `);
  await db.run(sql`
    UPDATE profile_privacy_settings SET deleted_at = ${STAMP} WHERE owner_id = 'bob'
  `);
  await db.run(sql`
    UPDATE profile_details SET deleted_at = ${STAMP} WHERE owner_id = 'alice'
  `);
  const defaultView = await viewBob(db, 'alice');
  expect(defaultView).toMatchObject({
    isPrivateAccount: false,
    canViewProfile: true,
    playStyle: 'social',
    distanceKm: null,
  });
  expect(storedText(defaultView.locationLabel)).toBe('Phoenix, US');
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
  expect(storedText(profile.username)).toBe('bob');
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

test('recommendations rank by shared match seats across all four colors', async () => {
  const db = await openConformanceDb(SOCIAL_TABLES);
  for (const id of ['alice', 'bob', 'charlie', 'dana']) {
    await insertProfile(db, id);
  }
  await insertFinishedGame(db);
  await db.run(sql`
    INSERT INTO chess_multiplayer_games (
      id, white_id, black_id, red_id, blue_id, created_at, deleted_at
    ) VALUES
      (${'game-2'}, ${'bob'}, ${'alice'}, ${'charlie'}, ${'charlie'}, ${STAMP}, NULL),
      (${'game-3'}, ${'charlie'}, ${'alice'}, ${'alice'}, ${'bob'}, ${STAMP}, NULL),
      (${'game-4'}, ${'charlie'}, NULL, NULL, ${'alice'}, ${STAMP}, NULL),
      (${'deleted'}, ${'alice'}, ${'bob'}, NULL, NULL, ${STAMP}, ${STAMP}),
      (${'unrelated'}, ${'bob'}, ${'dana'}, NULL, NULL, ${STAMP}, NULL)
  `);

  const { recommendations } = plain(
    await recommendedFriendsRunner.run(ctx(db, 'alice'), { limit: 8 })
  );
  expect(
    recommendations.map(({ userId, score, reasons }) => ({
      userId,
      score,
      reasons,
    }))
  ).toEqual([
    {
      userId: 'charlie',
      score: 100,
      reasons: [{ code: 'played_together', count: 4 }],
    },
    {
      userId: 'bob',
      score: 75,
      reasons: [{ code: 'played_together', count: 3 }],
    },
    { userId: 'dana', score: 1, reasons: [] },
  ]);
});
