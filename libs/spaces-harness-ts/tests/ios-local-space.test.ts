import { expect, test } from 'bun:test';
import { createLocalSpace } from '@libs/spaces-client-ts/ios-create-local-space';
import { hostedSpacesCountSql } from '@libs/spaces-client-ts/ios-hosted-count';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';

const identity = {
  userId: '11111111-1111-4111-8111-111111111111',
  deviceId: '22222222-2222-4222-8222-222222222222',
  sessionToken: null,
};

test('a local space create prepares its tables and counts as hosted', async () => {
  const db = SqlClientImplBunSqlite.openMemory();
  const created = await createLocalSpace(db, identity);
  const rows = await db.query(hostedSpacesCountSql(identity.userId));
  const hosted = rows[0]?.hosted;
  expect(created).toBe(true);
  expect(Number(hosted)).toBe(1);
});
