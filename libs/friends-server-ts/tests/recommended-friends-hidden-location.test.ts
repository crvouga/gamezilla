import { expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { recommendedFriendsRunner } from '@libs/friends-server-ts/recommended-friends-runner';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import type { RecommendedFriend } from '@libs/friends-shared-ts/recommended-friends-query';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import type { LocationVisibilityLevel } from '@libs/profile-shared-ts/social-types';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { runResultQuery } from '@pkgs/sync-engine-server-ts/run-result-query';
import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';

const STAMP = '2026-10-01T00:00:00.000Z';
const CITY = 'Hidden Hollow';
const REGION = 'Quiet Reach';
const COUNTRY = 'Northland';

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

function recommendationsOf(response: QueryResponse): readonly RecommendedFriend[] {
  if (response.status !== 'ok') {
    throw new Error(`recommendedFriends returned ${response.status}`);
  }
  const value: unknown = response.result.value;
  if (typeof value !== 'object' || value === null || !('recommendations' in value)) {
    throw new Error('recommendedFriends returned no recommendations');
  }
  const recommendations = value.recommendations;
  if (!Array.isArray(recommendations)) {
    throw new Error('recommendedFriends recommendations were not a list');
  }
  return recommendations as readonly RecommendedFriend[];
}

async function seedPair(
  db: SqlClient,
  bobVisibility: LocationVisibilityLevel
): Promise<void> {
  for (const id of ['alice', 'bob'] as const) {
    await db.run(sql`
      INSERT INTO profile (id, username, username_norm, created_at, updated_at)
      VALUES (${id}, ${id}, ${id}, ${STAMP}, ${STAMP})
    `);
    await db.run(sql`
      INSERT INTO profile_details (
        id, owner_id, city, region, country, created_at, updated_at
      ) VALUES (
        ${`details-${id}`}, ${id}, ${CITY}, ${REGION}, ${COUNTRY}, ${STAMP}, ${STAMP}
      )
    `);
  }
  await db.run(sql`
    INSERT INTO profile_privacy_settings (
      id, owner_id, location_visibility, friend_requests_policy,
      discoverable_in_recommendations, created_at, updated_at
    ) VALUES (
      ${'privacy-bob'}, ${'bob'}, ${bobVisibility}, ${'everyone'}, ${true},
      ${STAMP}, ${STAMP}
    )
  `);
}

async function aliceReadsBob(
  bobVisibility: LocationVisibilityLevel
): Promise<RecommendedFriend> {
  const db = await openConformanceDb([
    ...BILLING_TABLES,
    ...FRIENDS_TABLES,
    ...PROFILE_TABLES,
    spaces,
    spacesUsers,
  ]);
  try {
    await seedPair(db, bobVisibility);
    const response = await runResultQuery(
      {
        db,
        auth: {
          actorId: 'alice',
          deviceId: 'alice-device',
          accountId: 'alice',
          isAnon: false,
          now: () => new Date(STAMP),
        },
        nextCheckpoint: () => 'cp-1',
      },
      recommendedFriendsRunner,
      { params: { limit: 8 } }
    );
    const [bob] = recommendationsOf(response);
    expect(bob?.userId).toBe('bob');
    if (bob === undefined) throw new Error('Alice received no row for Bob');
    return bob;
  } finally {
    await db.disconnect();
  }
}

function placeLabels(friend: RecommendedFriend): readonly string[] {
  return friend.reasons.flatMap((reason) => {
    const label = storedText(reason.label);
    return label === null ? [] : [label];
  });
}

test('Alice does not receive Bob’s city when he hides his location', async () => {
  const bob = await aliceReadsBob('nobody');
  expect(bob.distanceKm).toBeNull();
  expect(bob.reasons.map((reason) => reason.code)).not.toContain('same_city');
  expect(bob.reasons.map((reason) => reason.code)).not.toContain('same_region');
  expect(bob.reasons.map((reason) => reason.code)).not.toContain('same_country');
  expect(placeLabels(bob)).not.toContain(CITY);
  expect(placeLabels(bob)).not.toContain(REGION);
  expect(placeLabels(bob)).not.toContain(COUNTRY);
});

test('Alice does not receive a finer place than Bob allows', async () => {
  const bob = await aliceReadsBob('region');
  expect(bob.reasons.map((reason) => reason.code)).not.toContain('same_city');
  expect(bob.reasons).toContainEqual(
    expect.objectContaining({ code: 'same_region' })
  );
  expect(placeLabels(bob)).not.toContain(CITY);
  expect(placeLabels(bob)).toContain(REGION);
});

test('Alice still sees a shared city when Bob shows city location', async () => {
  const bob = await aliceReadsBob('city');
  expect(bob.reasons).toContainEqual(
    expect.objectContaining({ code: 'same_city' })
  );
  expect(placeLabels(bob)).toContain(CITY);
});
