import { expect, test } from 'bun:test';
import { openConcurrentPostgres } from '@pkgs/sql-client-root-harness-ts/open-concurrent-postgres';
import { loadData } from '@pkgs/sql-client-root-shared-ts/port';
import sql from '@pkgs/sql-root-shared-ts/sql';

test('portable JSON array cells are bound as JSON rather than native SQL arrays', async () => {
  // regression: postgres-checkpoint-json-array
  await using pg = await openConcurrentPostgres('pool');
  await pg.db.run(
    sql`CREATE TABLE choices (id text PRIMARY KEY, choices jsonb NOT NULL)`
  );
  await loadData(pg.db, {
    version: 1,
    tables: {
      choices: {
        columns: ['id', 'choices'],
        rows: [['alice', ['e2e4', 'e7e5']]],
      },
    },
  });
  const rows = await pg.db.query<{ choices: unknown }>(
    sql`SELECT choices FROM choices`
  );
  expect(rows).toEqual([{ choices: ['e2e4', 'e7e5'] }]);
});
