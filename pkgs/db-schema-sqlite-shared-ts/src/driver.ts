import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
// @sql-vendor-ok

import { asPhysicalIdent } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident, raw } from '@pkgs/sql-root-shared-ts/sql';
import { readSqliteCatalog } from './catalog';
import { emitClientOperation } from './emit';

export type SqliteOwnership = 'whole-db' | 'declared-only';

export type SqliteDriverOptions = {
  readonly ownership?: SqliteOwnership;
};

export type SqliteDriver = {
  reconcile(): Promise<void>;
};

const STAGING_PREFIX = '_old_';

export async function dropSqliteTables(
  client: SqlClient,
  names: readonly string[],
  existing: ReadonlySet<string>
): Promise<void> {
  const physical = new Map(
    Array.from(existing, (name) => [name.toLowerCase(), name])
  );
  for (const name of names) {
    const key = name.toLowerCase();
    for (const candidate of [key, STAGING_PREFIX + key]) {
      const table = physical.get(candidate);
      if (table !== undefined) {
        await client.run(
          raw(`DROP TABLE IF EXISTS "${asPhysicalIdent(table)}"`)
        );
      }
    }
  }
}

async function recoverStagedRebuilds(
  client: SqlClient,
  owns: (table: string) => boolean
): Promise<void> {
  const rows = await client.query<{ name: string }>(
    raw(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '\\_old\\_%' ESCAPE '\\' ORDER BY name`
    )
  );
  const staged = rows.flatMap((row) => {
    const base = row.name.slice(STAGING_PREFIX.length);
    if (!owns(base)) return [];
    try {
      return [{ staging: row.name, table: asPhysicalIdent(base) }];
    } catch {
      return [];
    }
  });
  if (staged.length === 0) return;
  const foreignKeysWasOn = await readForeignKeysEnabled(client);
  await setPragma(client, 'PRAGMA foreign_keys = OFF');
  await setPragma(client, 'PRAGMA legacy_alter_table = ON');
  try {
    for (const { staging, table } of staged) {
      await client.run(sql`DROP TABLE IF EXISTS ${ident(table)}`);
      await client.run(
        sql`ALTER TABLE ${ident(staging)} RENAME TO ${ident(table)}`
      );
    }
  } finally {
    await setPragma(client, 'PRAGMA legacy_alter_table = OFF');
    if (foreignKeysWasOn) {
      await setPragma(client, 'PRAGMA foreign_keys = ON');
    }
  }
}

async function readForeignKeysEnabled(client: SqlClient): Promise<boolean> {
  try {
    const rows = await client.query<{ foreign_keys: number }>(
      raw('PRAGMA foreign_keys')
    );
    return Number(rows[0]?.foreign_keys ?? 0) === 1;
  } catch {
    return false;
  }
}

async function setPragma(client: SqlClient, statement: string): Promise<void> {
  try {
    await client.run(raw(statement));
  } catch {}
}

async function runRebuild(
  client: SqlClient,
  statements: readonly Sql<unknown>[]
): Promise<void> {
  const foreignKeysWasOn = await readForeignKeysEnabled(client);
  await setPragma(client, 'PRAGMA foreign_keys = OFF');
  await setPragma(client, 'PRAGMA legacy_alter_table = ON');
  try {
    for (const stmt of statements) {
      await client.run(stmt);
    }
  } finally {
    await setPragma(client, 'PRAGMA legacy_alter_table = OFF');
    if (foreignKeysWasOn) {
      await setPragma(client, 'PRAGMA foreign_keys = ON');
    }
  }
}

export function sqlite(
  schema: Schema,
  client: SqlClient,
  options?: SqliteDriverOptions
): SqliteDriver {
  const ownership = options?.ownership ?? 'declared-only';
  return {
    async reconcile(): Promise<void> {
      const declared = schema._declared;
      const declaredNames = new Set(Object.keys(declared.tables));
      await recoverStagedRebuilds(
        client,
        (table) => ownership === 'whole-db' || declaredNames.has(table)
      );
      const catalog = await readSqliteCatalog(client, declaredNames);
      const plan = planClient(declared, catalog, { ownership });
      if (!plan.ok) {
        const detail = plan.drift
          .map((d) => `${d.path}: ${d.message}`)
          .join('\n');
        throw new Error(`db-schema sqlite reconcile drift:\n${detail}`);
      }
      for (const op of plan.operations) {
        const statements = emitClientOperation(op, declared);
        if (op.kind === 'rebuild_table') {
          await runRebuild(client, statements);
          continue;
        }
        for (const stmt of statements) {
          await client.run(stmt);
        }
      }
    },
  };
}
