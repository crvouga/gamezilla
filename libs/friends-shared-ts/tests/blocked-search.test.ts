import { expect, test } from 'bun:test';
import { searchProfiles } from '@libs/friends-shared-ts/search-profiles-query';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { queryCtxOver } from './query-context.fixture';

const STAMP = '2026-10-01T00:00:00.000Z';

test('the server withholds a blocker from search while preserving the unblock route', async () => {
  // regression: friend-block-server-search-disclosure
  const db = await openConformanceDb([...FRIENDS_TABLES, ...PROFILE_TABLES]);
  try {
    await db.run(sql`
      INSERT INTO profile (id, username, username_norm, created_at, updated_at)
      VALUES (${'alice'}, ${'alice'}, ${'alice'}, ${STAMP}, ${STAMP}),
        (${'bob'}, ${'bob'}, ${'bob'}, ${STAMP}, ${STAMP})`);
    await db.run(sql`
      INSERT INTO friends_blocks (id, blocker_id, blocked_id, created_at, updated_at)
      VALUES (${'alice-blocks-bob'}, ${'alice'}, ${'bob'}, ${STAMP}, ${STAMP})`);
    const context = (person: string) =>
      queryCtxOver(db, {
        actorId: person,
        accountId: person,
        deviceId: person,
        isAnon: false,
        now: () => new Date(STAMP),
      });
    expect(
      await searchProfiles.run(context('bob'), { query: 'alice' })
    ).toEqual({ profile: [] });
    const found = await searchProfiles.run(context('alice'), { query: 'bob' });
    expect(found['profile']).toHaveLength(1);
    await db.run(
      sql`UPDATE friends_blocks SET deleted_at = ${STAMP} WHERE id = ${'alice-blocks-bob'}`
    );
    const unblocked = await searchProfiles.run(context('bob'), {
      query: 'alice',
    });
    expect(unblocked['profile']).toHaveLength(1);
    await db.run(
      sql`UPDATE profile SET deleted_at = ${STAMP} WHERE id = ${'alice'}`
    );
    const removed = await searchProfiles.run(context('bob'), {
      query: 'alice',
    });
    expect(removed['profile']).toEqual([
      expect.objectContaining({ id: 'alice', deleted_at: STAMP }),
    ]);
  } finally {
    await db.disconnect();
  }
});

test('non-discoverable profiles are hidden from strangers but visible to friends', async () => {
  const db = await openConformanceDb([...FRIENDS_TABLES, ...PROFILE_TABLES]);
  try {
    await db.run(sql`
      INSERT INTO profile (id, username, username_norm, created_at, updated_at)
      VALUES (${'alice'}, ${'alice'}, ${'alice'}, ${STAMP}, ${STAMP}),
        (${'bob'}, ${'bob'}, ${'bob'}, ${STAMP}, ${STAMP}),
        (${'cara'}, ${'cara'}, ${'cara'}, ${STAMP}, ${STAMP})`);
    await db.run(sql`
      INSERT INTO profile_privacy_settings (
        id, owner_id, discoverable_in_search, created_at, updated_at
      ) VALUES
        (${'ps-alice'}, ${'alice'}, ${false}, ${STAMP}, ${STAMP}),
        (${'ps-cara'}, ${'cara'}, ${false}, ${STAMP}, ${STAMP})`);
    const context = (person: string) =>
      queryCtxOver(db, {
        actorId: person,
        accountId: person,
        deviceId: person,
        isAnon: false,
        now: () => new Date(STAMP),
      });
    expect(
      await searchProfiles.run(context('bob'), { query: 'alice' })
    ).toEqual({ profile: [] });
    expect(await searchProfiles.run(context('bob'), { query: 'cara' })).toEqual(
      { profile: [] }
    );
    await db.run(sql`
      INSERT INTO friends_friendships (id, user_low, user_high, created_at, updated_at)
      VALUES
        (${'f-ab'}, ${'alice'}, ${'bob'}, ${STAMP}, ${STAMP}),
        (${'f-bc'}, ${'bob'}, ${'cara'}, ${STAMP}, ${STAMP})`);
    const aliceFound = await searchProfiles.run(context('bob'), {
      query: 'alice',
    });
    expect(aliceFound['profile']).toHaveLength(1);
    const caraFound = await searchProfiles.run(context('bob'), {
      query: 'cara',
    });
    expect(caraFound['profile']).toHaveLength(1);
  } finally {
    await db.disconnect();
  }
});
