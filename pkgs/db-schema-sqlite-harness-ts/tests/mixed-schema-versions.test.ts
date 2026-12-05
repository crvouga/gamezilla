import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { readSqliteCatalog } from '@pkgs/db-schema-sqlite-shared-ts/catalog';
import { sqlite } from '@pkgs/db-schema-sqlite-shared-ts/driver';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

function schema(args: {
  readonly title?: boolean;
  readonly summary?: boolean;
  readonly retireTitle?: boolean;
}) {
  return registerTables([
    defineTable({
      domain: 'notes',
      name: 'notes',
      columns: {
        body: 'text',
        ...(args.title ? { title: 'text' as const } : {}),
        ...(args.summary ? { summary: 'text' as const } : {}),
      },
      ...(args.retireTitle
        ? {
            retiredColumns: [
              { name: 'title', type: 'text' as const, note: 'removed' },
            ],
          }
        : {}),
    }),
  ]);
}

function openClient(): SqlClientImplBunSqlite {
  return new SqlClientImplBunSqlite(new Database(':memory:'));
}

async function reconcileTo(
  client: SqlClientImplBunSqlite,
  target: ReturnType<typeof schema>
): Promise<void> {
  await expect(sqlite(target, client).reconcile()).resolves.toBeUndefined();
}

function readBodies(client: SqlClientImplBunSqlite) {
  return client.query<{ id: string; body: string }>(
    raw(`SELECT id, body FROM notes ORDER BY id`)
  );
}

function readTitles(client: SqlClientImplBunSqlite) {
  return client.query<{ id: string; title: string | null }>(
    raw(`SELECT id, title FROM notes ORDER BY id`)
  );
}

function readBodyAndTitle(client: SqlClientImplBunSqlite) {
  return client.query<{ id: string; body: string; title: string | null }>(
    raw(`SELECT id, body, title FROM notes ORDER BY id`)
  );
}

function readBodyAndSummary(client: SqlClientImplBunSqlite) {
  return client.query<{ id: string; body: string; summary: string | null }>(
    raw(`SELECT id, body, summary FROM notes ORDER BY id`)
  );
}

async function expectColumnNames(
  client: SqlClientImplBunSqlite,
  expected: readonly string[]
): Promise<void> {
  const catalog = await readSqliteCatalog(client);
  const names = catalog.tables
    .get('notes')
    ?.columns.map((column) => column.name);
  for (const name of expected) {
    expect(names).toContain(name);
  }
}

describe('sqlite mixed schema versions', () => {
  test('one file remains readable through v1, v2, v1, and v3', async () => {
    const client = openClient();
    const v1 = schema({});
    const v2 = schema({ title: true });
    const v3 = schema({ summary: true, retireTitle: true });

    await reconcileTo(client, v1);
    await client.run(
      raw(`INSERT INTO notes (id, body) VALUES ('v1', 'body-v1')`)
    );
    expect(await readBodies(client)).toEqual([{ id: 'v1', body: 'body-v1' }]);

    await reconcileTo(client, v2);
    await client.run(
      raw(
        `INSERT INTO notes (id, body, title) VALUES ('v2', 'body-v2', 'title-v2')`
      )
    );
    expect(await readBodies(client)).toEqual([
      { id: 'v1', body: 'body-v1' },
      { id: 'v2', body: 'body-v2' },
    ]);
    expect(await readTitles(client)).toEqual([
      { id: 'v1', title: null },
      { id: 'v2', title: 'title-v2' },
    ]);

    await reconcileTo(client, v1);
    expect(await readBodyAndTitle(client)).toEqual([
      { id: 'v1', body: 'body-v1', title: null },
      { id: 'v2', body: 'body-v2', title: 'title-v2' },
    ]);

    await reconcileTo(client, v3);
    await client.run(
      raw(
        `INSERT INTO notes (id, body, summary) VALUES ('v3', 'body-v3', 'summary-v3')`
      )
    );
    expect(await readBodyAndSummary(client)).toEqual([
      { id: 'v1', body: 'body-v1', summary: null },
      { id: 'v2', body: 'body-v2', summary: null },
      { id: 'v3', body: 'body-v3', summary: 'summary-v3' },
    ]);
    await expectColumnNames(client, ['body', 'summary', 'title']);
  });
});
