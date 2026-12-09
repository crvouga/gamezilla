import { beforeEach, describe, expect, test } from 'bun:test';
import { buildCurrentSpaceEntries } from '@libs/spaces-client-ts/build-current-space-entries';
import {
  sharedLiveSpaceIdsSql,
  stoppedHostedSpaceIdsSql,
} from '@libs/spaces-client-ts/my-live-space-seat-sql';
import { spaceUserEntityId } from '@libs/spaces-shared-ts/participation-ids';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

const HOST_SPACE = 'space-host-1';
const SHARED_SPACE = 'space-shared-1';
const FRIEND_HOST_SPACE = 'space-friend-host-1';
const DEVICE_ID = 'device-aaaaaaaa-0000';
const ACCOUNT_ID = 'account-bbbbbbbb-1111';
const OTHER_ACCOUNT = 'account-other-cccc-2222';
const FRIEND_GUEST = 'account-friend-guest-3333';

const friendsFriendships = defineTable({
  domain: 'friends',
  name: 'friends_friendships',
  columns: {
    user_low: 'text',
    user_high: 'text',
    source_request_id: 'text',
  },
  uniqueIndexes: [['user_low', 'user_high']],
});

function openSql(): SqlClientImplBunSqlite {
  return SqlClientImplBunSqlite.open(':memory:');
}

async function migrate(db: SqlClient): Promise<void> {
  await reconcileSqliteSchema(
    db,
    registerTables([...SPACES_TABLES, friendsFriendships])
  );
}

async function seedSpace(
  db: SqlClient,
  args: {
    readonly id: string;
    readonly hostAccountId: string;
    readonly visibility: string;
    readonly stoppedAt: string | null;
    readonly createdAt: string;
  }
): Promise<void> {
  await db.run(sql<void>`
    INSERT INTO spaces (
      id, host_id, host_member_id, host_account_id, visibility, ended_at, created_at
    )
    VALUES (
      ${args.id},
      ${DEVICE_ID},
      ${args.hostAccountId},
      ${args.hostAccountId},
      ${args.visibility},
      ${args.stoppedAt},
      ${args.createdAt}
    )
  `);
}

async function seedSpaceUser(
  db: SqlClient,
  spaceId: string,
  userId: string
): Promise<void> {
  await db.run(sql<void>`
    INSERT INTO spaces_users (id, space_id, user_id, created_at, created_by_account_id, joined, participation_revision)
    VALUES (
      ${spaceUserEntityId(spaceId, userId)},
      ${spaceId},
      ${userId},
      ${'2026-01-01T00:00:00.000Z'},
      ${OTHER_ACCOUNT}, ${true}, ${0}
    )
  `);
}

async function queryIds(
  db: SqlClient,
  query: Sql<{ readonly id: string }>
): Promise<string[]> {
  const rows = await db.query(query);
  return rows.map((r) => r.id);
}

function sharedSpaceIds(db: SqlClient): Promise<string[]> {
  return queryIds(
    db,
    sharedLiveSpaceIdsSql({ memberId: ACCOUNT_ID, deviceId: DEVICE_ID })
  );
}

async function seedFriendship(
  db: SqlClient,
  args: { readonly id: string; readonly otherAccountId: string }
): Promise<void> {
  await db.run(sql<void>`
    INSERT INTO friends_friendships (id, user_low, user_high, deleted_at, created_at)
    VALUES (${args.id}, ${ACCOUNT_ID}, ${args.otherAccountId}, ${null}, ${'2026-01-01T00:00:00.000Z'})
  `);
}

describe('my-live-space-seat-sql — host / spaces_users lobby', () => {
  let db: SqlClientImplBunSqlite;

  beforeEach(async () => {
    db = openSql();
    await migrate(db);
  });

  test('the first lobby result places a hosted space in its own group', async () => {
    await seedSpace(db, {
      id: HOST_SPACE,
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    });

    const rows = await db.query(
      sharedLiveSpaceIdsSql({ memberId: ACCOUNT_ID, deviceId: DEVICE_ID })
    );
    expect(rows).toEqual([{ id: HOST_SPACE, hosted_by_viewer: 1 }]);
  });

  test('stopped host space is excluded from shared list', async () => {
    await seedSpace(db, {
      id: HOST_SPACE,
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: '2026-01-02T01:00:00.000Z',
      createdAt: '2026-01-02T00:00:00.000Z',
    });

    expect(await sharedSpaceIds(db)).not.toContain(HOST_SPACE);
  });

  // regression: ghost-space-lobby-tombstones
  test('deleted host space is excluded from the lobby even when not stopped', async () => {
    await seedSpace(db, {
      id: HOST_SPACE,
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    await db.run(sql`
      UPDATE spaces SET deleted_at = ${'2026-01-03T00:00:00.000Z'}
      WHERE id = ${HOST_SPACE}
    `);

    expect(await sharedSpaceIds(db)).not.toContain(HOST_SPACE);
  });
});

describe('my-live-space-seat-sql — shared seats and friends', () => {
  let db: SqlClientImplBunSqlite;

  beforeEach(async () => {
    db = openSql();
    await migrate(db);
  });

  test('spaces_users ACL private space appears in shared list', async () => {
    await seedSpace(db, {
      id: SHARED_SPACE,
      hostAccountId: OTHER_ACCOUNT,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-03T00:00:00.000Z',
    });
    await seedSpaceUser(db, SHARED_SPACE, ACCOUNT_ID);

    expect(await sharedSpaceIds(db)).toContain(SHARED_SPACE);
  });

  test('friend-hosted live private space appears in shared list', async () => {
    await seedSpace(db, {
      id: FRIEND_HOST_SPACE,
      hostAccountId: OTHER_ACCOUNT,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-04T00:00:00.000Z',
    });
    await seedFriendship(db, {
      id: 'friendship-1',
      otherAccountId: OTHER_ACCOUNT,
    });

    expect(await sharedSpaceIds(db)).toContain(FRIEND_HOST_SPACE);
  });

  test('a friend seated in someone else’s live space appears in shared list', async () => {
    await seedSpace(db, {
      id: SHARED_SPACE,
      hostAccountId: OTHER_ACCOUNT,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-05T00:00:00.000Z',
    });
    await seedSpaceUser(db, SHARED_SPACE, FRIEND_GUEST);
    await seedFriendship(db, {
      id: 'friendship-2',
      otherAccountId: FRIEND_GUEST,
    });

    expect(await sharedSpaceIds(db)).toContain(SHARED_SPACE);
  });
});

describe('my-live-space-seat-sql — current space entries', () => {
  test('buildCurrentSpaceEntries uses live joined rows', () => {
    expect(
      buildCurrentSpaceEntries(
        [
          {
            id: HOST_SPACE,
            host_member_id: ACCOUNT_ID,
            host_account_id: ACCOUNT_ID,
            stopped_at: null,
          },
        ],
        ACCOUNT_ID
      )
    ).toEqual([{ spaceId: HOST_SPACE, role: 'host' }]);
    expect(
      buildCurrentSpaceEntries(
        [
          {
            id: HOST_SPACE,
            host_member_id: ACCOUNT_ID,
            host_account_id: ACCOUNT_ID,
            stopped_at: '2026-01-02T01:00:00.000Z',
          },
        ],
        ACCOUNT_ID
      )
    ).toEqual([]);
  });
});

describe('my-live-space-seat-sql — stopped spaces', () => {
  let db: SqlClientImplBunSqlite;

  beforeEach(async () => {
    db = openSql();
    await migrate(db);
  });

  test('the host finds their stopped spaces, most recently stopped first', async () => {
    await seedSpace(db, {
      id: 'space-stopped-old',
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: '2026-01-02T01:00:00.000Z',
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    await seedSpace(db, {
      id: 'space-stopped-new',
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: '2026-01-03T01:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const rows = await db.query(
      stoppedHostedSpaceIdsSql({ memberId: ACCOUNT_ID })
    );
    expect(rows.map((row) => row.id)).toEqual([
      'space-stopped-new',
      'space-stopped-old',
    ]);
  });

  test('live, deleted and friends’ spaces are not listed', async () => {
    await seedSpace(db, {
      id: HOST_SPACE,
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    await seedSpace(db, {
      id: 'space-friends-stopped',
      hostAccountId: OTHER_ACCOUNT,
      visibility: 'private',
      stoppedAt: '2026-01-02T01:00:00.000Z',
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    await seedSpace(db, {
      id: 'space-deleted',
      hostAccountId: ACCOUNT_ID,
      visibility: 'private',
      stoppedAt: '2026-01-02T01:00:00.000Z',
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    await db.run(sql`
      UPDATE spaces SET deleted_at = ${'2026-01-03T00:00:00.000Z'}
      WHERE id = ${'space-deleted'}
    `);
    expect(
      await db.query(stoppedHostedSpaceIdsSql({ memberId: ACCOUNT_ID }))
    ).toEqual([]);
  });
});
