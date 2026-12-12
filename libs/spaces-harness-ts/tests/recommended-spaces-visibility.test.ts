import { describe, expect, test } from 'bun:test';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { recommendedSpacesRunner } from '@libs/spaces-server-ts/recommended-spaces-runner';
import { spaceUserEntityId } from '@libs/spaces-shared-ts/participation-ids';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql, { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { isComputedResult } from '@pkgs/sync-engine-shared-ts/result-query';

const NOW = '2026-12-11T08:00:00.000Z';
const VIEWER = 'viewer-account';
const STRANGER = 'stranger-account';
const FRIEND = 'friend-account';

async function openWorld(): Promise<SqlClient> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await reconcileSqliteSchema(
    db,
    registerTables([...SPACES_TABLES, ...FRIENDS_TABLES, ...PROFILE_TABLES])
  );
  for (const id of [STRANGER, FRIEND]) {
    await db.run(sql`
      INSERT INTO profile (id, username, created_at, updated_at, deleted_at)
      VALUES (${id}, ${id}, ${NOW}, ${NOW}, ${null})
    `);
  }
  await db.run(sql`
    INSERT INTO friends_friendships (
      id, user_low, user_high, created_at, updated_at, deleted_at
    ) VALUES (${'friendship'}, ${FRIEND}, ${VIEWER}, ${NOW}, ${NOW}, ${null})
  `);
  return db;
}

async function seedSpace(
  db: SqlClient,
  args: {
    readonly id: string;
    readonly host: string;
    readonly visibility: string;
  }
): Promise<void> {
  await db.run(sql`
    INSERT INTO spaces (
      id, host_id, host_member_id, host_account_id, visibility,
      created_at, updated_at, stopped_at, ended_at, deleted_at
    ) VALUES (
      ${args.id}, ${args.host}, ${args.host}, ${args.host}, ${args.visibility},
      ${NOW}, ${NOW}, ${null}, ${null}, ${null}
    )
  `);
}

async function listed(db: SqlClient, spaceId: string): Promise<void> {
  await db.run(sql`
    INSERT INTO spaces_users (
      id, space_id, user_id, created_at, updated_at, joined,
      participation_revision, deleted_at
    ) VALUES (
      ${spaceUserEntityId(spaceId, VIEWER)}, ${spaceId}, ${VIEWER},
      ${NOW}, ${NOW}, ${false}, ${0}, ${null}
    )
  `);
}

async function recommendedIds(db: SqlClient): Promise<readonly string[]> {
  const result = await recommendedSpacesRunner.run(
    {
      db: {
        query: (statement) =>
          db.query(
            new Sql<Record<string, unknown>>(
              statement.strings,
              statement.values
            )
          ),
      },
      env: {
        actorId: VIEWER,
        deviceId: 'viewer-device',
        accountId: VIEWER,
        isAnon: false,
        now: () => new Date(NOW),
      },
    },
    { limit: 10 }
  );
  const { spaces } = isComputedResult(result) ? result.value : result;
  return spaces.map((space) => space.spaceId).sort();
}

describe('recommended spaces only offer spaces the viewer may join', () => {
  // regression: recommended-private-space-leak
  test('a private space hosted by a stranger is not recommended', async () => {
    const db = await openWorld();
    await seedSpace(db, { id: 'open', host: STRANGER, visibility: 'public' });
    await seedSpace(db, {
      id: 'closed',
      host: STRANGER,
      visibility: 'private',
    });
    await seedSpace(db, { id: 'friends', host: FRIEND, visibility: 'private' });
    await seedSpace(db, {
      id: 'invited',
      host: STRANGER,
      visibility: 'private',
    });
    await listed(db, 'invited');
    expect(await recommendedIds(db)).toEqual(['friends', 'invited', 'open']);
  });
});
