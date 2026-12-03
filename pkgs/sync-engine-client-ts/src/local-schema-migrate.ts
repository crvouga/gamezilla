// @sql-vendor-ok

import { uniqueIndexDriftTables } from '@pkgs/db-schema-root-shared-ts/compatibility';
import { asPhysicalIdent } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { Schema } from '@pkgs/db-schema-root-shared-ts/types';
import {
  readSqliteCatalog,
  readSqliteTableNames,
} from '@pkgs/db-schema-sqlite-shared-ts/catalog';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw, unsafe } from '@pkgs/sql-root-shared-ts/sql';
import {
  FRAMEWORK_CACHE_TABLE_NAMES,
  FRAMEWORK_DURABLE_TABLE_NAMES,
} from '@pkgs/sync-engine-shared-ts/framework-server-ddl';
import {
  SYNC_ENGINE_OPTIMISTIC_PEER_ROWS,
  syncEngineLocalSchema,
} from '@pkgs/sync-engine-shared-ts/tables';
import {
  ensureFrameworkSchema,
  markPendingForCacheReplay,
  needsCacheReplay,
  RETIRED_LOCAL_TABLES,
  SCHEMA_EPOCH,
} from './local-schema';

async function dropSqliteTables(
  client: SqlClient,
  names: readonly string[],
  existing: ReadonlySet<string>
): Promise<void> {
  const physical = new Map(
    Array.from(existing, (name) => [name.toLowerCase(), name])
  );
  for (const name of names) {
    const key = name.toLowerCase();
    for (const candidate of [key, `_old_${key}`]) {
      const table = physical.get(candidate);
      if (table !== undefined) {
        await client.run(
          raw(`DROP TABLE IF EXISTS "${asPhysicalIdent(table)}"`)
        );
      }
    }
  }
}

const VERSION_STRIDE = 1_000;
const DURABLE_TABLES = new Set<string>(FRAMEWORK_DURABLE_TABLE_NAMES);

export function getLocalSchemaTargetVersion(
  schemaEpoch: number = SCHEMA_EPOCH
): number {
  return schemaEpoch * VERSION_STRIDE;
}

export type LocalDomainSchema = {
  readonly domainSchema: Schema;
  readonly cacheTableNames: readonly string[];
};

function allCacheTableNames(schema: LocalDomainSchema): readonly string[] {
  return [
    ...schema.cacheTableNames.filter((name) => !DURABLE_TABLES.has(name)),
    ...FRAMEWORK_CACHE_TABLE_NAMES,
  ];
}

function rebuildableTableNames(schema: LocalDomainSchema): ReadonlySet<string> {
  return new Set([
    ...allCacheTableNames(schema),
    SYNC_ENGINE_OPTIMISTIC_PEER_ROWS,
  ]);
}

async function tablesMissingUniqueIndexes(
  db: SqlClient,
  schema: LocalDomainSchema
): Promise<readonly string[]> {
  const rebuildable = rebuildableTableNames(schema);
  const drifted: string[] = [];
  for (const declared of [
    syncEngineLocalSchema._declared,
    schema.domainSchema._declared,
  ]) {
    const catalog = await readSqliteCatalog(
      db,
      new Set(Object.keys(declared.tables))
    );
    drifted.push(
      ...uniqueIndexDriftTables(declared, catalog).filter((name) =>
        rebuildable.has(name)
      )
    );
  }
  return drifted;
}

async function readUserVersion(db: SqlClient): Promise<number> {
  const rows = await db.query(
    unsafe<{ user_version: number }>('PRAGMA user_version')
  );
  return Number(rows[0]?.user_version ?? 0);
}

async function ensureDomainTables(
  db: SqlClient,
  schema: LocalDomainSchema
): Promise<void> {
  try {
    await reconcileSqliteSchema(db, schema.domainSchema);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`ensureDomainTables/reconcile: ${detail}`, {
      cause: error,
    });
  }
}

async function createCurrentSchema(
  db: SqlClient,
  schema: LocalDomainSchema,
  tables: ReadonlySet<string>
): Promise<void> {
  try {
    await dropSqliteTables(db, RETIRED_LOCAL_TABLES, tables);
    await ensureFrameworkSchema(db);
    await reconcileOutbox(db);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`ensureFrameworkSchema: ${detail}`, { cause: error });
  }
  await ensureDomainTables(db, schema);
}

export type LocalMigratePhase =
  | 'before'
  | 'afterCacheWipe'
  | 'afterEnsure'
  | 'done';

export type MigrateLocalSchemaOptions = {
  readonly schemaEpoch?: number;
  readonly onLocalMigratePhase?: (
    phase: LocalMigratePhase
  ) => void | Promise<void>;
};

async function repairLocalCaches(args: {
  readonly db: SqlClient;
  readonly schema: LocalDomainSchema;
  readonly tables: ReadonlySet<string>;
  readonly wiped: boolean;
  readonly onPhase: MigrateLocalSchemaOptions['onLocalMigratePhase'];
}): Promise<boolean> {
  const { db, schema, tables, wiped, onPhase } = args;
  const unindexed = wiped ? [] : await tablesMissingUniqueIndexes(db, schema);
  const repair =
    wiped ||
    unindexed.length > 0 ||
    allCacheTableNames(schema).some((name) => !tables.has(name));
  if (repair && tables.size > 0) {
    await markPendingForCacheReplay(db);
  }
  if (wiped) {
    await dropSqliteTables(db, allCacheTableNames(schema), tables);
    await onPhase?.('afterCacheWipe');
  } else {
    await dropSqliteTables(db, unindexed, tables);
  }
  return repair;
}

export async function migrateLocalSchema(
  db: SqlClient,
  schema: LocalDomainSchema,
  options?: MigrateLocalSchemaOptions
): Promise<boolean> {
  const epoch = options?.schemaEpoch ?? SCHEMA_EPOCH;
  const targetVersion = getLocalSchemaTargetVersion(epoch);
  const onPhase = options?.onLocalMigratePhase;
  const previous = await readUserVersion(db);
  const previousEpoch = Math.floor(previous / VERSION_STRIDE);

  try {
    await onPhase?.('before');
    const tables = await readSqliteTableNames(db);
    const repair = await repairLocalCaches({
      db,
      schema,
      tables,
      wiped: previousEpoch < epoch,
      onPhase,
    });
    await createCurrentSchema(db, schema, tables);
    await onPhase?.('afterEnsure');
    if (previous < targetVersion) {
      await db.run(unsafe(`PRAGMA user_version = ${targetVersion}`));
    }
    await onPhase?.('done');
    return repair || (await needsCacheReplay(db));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `migrateLocalSchema failed (previous=${previous}, epoch=${previousEpoch}): ${detail}`,
      { cause: error }
    );
  }
}

export async function clearLocalCache(
  db: SqlClient,
  schema: LocalDomainSchema
): Promise<void> {
  const tables = await readSqliteTableNames(db);
  await markPendingForCacheReplay(db);
  await dropSqliteTables(db, allCacheTableNames(schema), tables);
  await createCurrentSchema(db, schema, tables);
}
