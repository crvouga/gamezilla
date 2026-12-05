import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { isNamespacedKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { MatchmakingSchemaDriftError } from '@pkgs/matchmaking-root-shared-ts/errors';
import type { MatchmakingSchema } from '@pkgs/matchmaking-root-shared-ts/schema';
import {
  installPostgresSqliteCompat,
  isPostgresSqlClient,
} from '@pkgs/postgres-sqlite-compat-shared-ts/install';
import { getUnderlyingSqlClient } from '@pkgs/sql-client-root-shared-ts/impl-agnostic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { PostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { MATCHMAKING_SCHEMA_STATE_ID, matchmakingSchema } from './tables';
import { isRecord } from './wire-values';

export type MigrateOptions = {
  readonly sqlClient: SqlClient;
  readonly schema?: MatchmakingSchema;
  readonly now: () => number;
};

const SCHEMA_VERSION = 8;

const DEFAULT_BUCKET_WIDTH = 50;

type ResolvedSchema = {
  readonly partitionKeys: readonly string[];
  readonly primaryNumericKey: string | undefined;
  readonly bucketWidth: number;
};

function resolveSchema(schema: MatchmakingSchema | undefined): ResolvedSchema {
  const partitionKeys = schema?.partitionKeys ?? [];
  assert.array(partitionKeys, 'migrate: schema.partitionKeys must be an array');
  for (const k of partitionKeys) {
    assert.nonEmptyString(
      k,
      'migrate: schema.partitionKeys entries must be non-empty strings'
    );
    assert.ok(
      isNamespacedKeyword(k),
      'migrate: partitionKeys must be namespaced keywords',
      { k }
    );
  }
  const primaryNumericKey = schema?.primaryNumericKey;
  if (primaryNumericKey !== undefined) {
    assert.nonEmptyString(
      primaryNumericKey,
      'migrate: schema.primaryNumericKey must be a non-empty string'
    );
    assert.ok(
      isNamespacedKeyword(primaryNumericKey),
      'migrate: primaryNumericKey must be a namespaced keyword',
      { primaryNumericKey }
    );
  }
  const bucketWidth = schema?.bucketWidth ?? DEFAULT_BUCKET_WIDTH;
  assert.ok(
    Number.isFinite(bucketWidth) && bucketWidth > 0,
    'migrate: schema.bucketWidth must be a positive finite number',
    { bucketWidth }
  );
  return { partitionKeys, primaryNumericKey, bucketWidth };
}

function fingerprintSchema(schema: ResolvedSchema): string {
  return JSON.stringify({
    version: SCHEMA_VERSION,
    partitionKeys: schema.partitionKeys,
    primaryNumericKey: schema.primaryNumericKey ?? null,
    bucketWidth: schema.bucketWidth,
  });
}

export function fingerprintForOptions(
  schema: MatchmakingSchema | undefined
): string {
  return fingerprintSchema(resolveSchema(schema));
}

function isPostgresDbScope(value: unknown): value is PostgresDbScope {
  if (!isRecord(value)) return false;
  const { schema } = value;
  return typeof schema === 'string';
}

function postgresDbScopeOf(client: SqlClient): PostgresDbScope {
  const scope: unknown = 'dbScope' in client ? client.dbScope : undefined;
  if (!isPostgresDbScope(scope))
    throw new Error('matchmaking: postgres client has no database scope');
  return scope;
}

async function applyMatchmakingSchema(sqlClient: SqlClient): Promise<void> {
  const engine = getUnderlyingSqlClient(sqlClient);
  if (await isPostgresSqlClient(engine)) {
    await reconcilePostgresSchema(
      engine,
      matchmakingSchema,
      postgresDbScopeOf(engine),
      {
        skipAdvisoryLock: true,
        alreadyInTransaction: false,
      }
    );
    return;
  }
  await reconcileSqliteSchema(engine, matchmakingSchema);
}

async function upsertSchemaFingerprint(
  sqlClient: SqlClient,
  fp: string,
  nowMs: number
): Promise<void> {
  const iso = new Date(nowMs).toISOString();
  await sqlClient.run(
    sql<void>`
      INSERT INTO matchmaking_schema_state (
        id, schema_fingerprint, created_at, updated_at, deleted_at
      )
      VALUES (
        ${MATCHMAKING_SCHEMA_STATE_ID},
        ${fp},
        ${iso},
        ${iso},
        ${null}
      )
      ON CONFLICT (id) DO UPDATE
        SET schema_fingerprint = excluded.schema_fingerprint,
            updated_at = excluded.updated_at,
            deleted_at = NULL`
  );
}

async function recordSchemaFingerprint(
  sqlClient: SqlClient,
  schema: ResolvedSchema,
  nowMs: number
): Promise<void> {
  const fp = fingerprintSchema(schema);
  const state = await sqlClient.query(
    sql<{ schema_fingerprint: string }>`
      SELECT schema_fingerprint
        FROM matchmaking_schema_state
       WHERE id = ${MATCHMAKING_SCHEMA_STATE_ID}
         AND deleted_at IS NULL`
  );
  const currentFp = state[0]?.schema_fingerprint ?? null;
  if (currentFp === fp) return;
  if (currentFp !== null) {
    const active = await sqlClient.query(sql<{ id: string }>`
      SELECT id FROM matchmaking_waiting WHERE deleted_at IS NULL LIMIT 1`);
    if (active.length > 0) throw new MatchmakingSchemaDriftError(fp, currentFp);
  }
  await upsertSchemaFingerprint(sqlClient, fp, nowMs);
}

type SerialRunner = <T>(task: () => Promise<T>) => Promise<T>;

function createSerialRunner(): SerialRunner {
  let tail: Promise<void> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = tail.then(task, task);
    tail = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };
}

const runMigrationSerially = createSerialRunner();

export async function migrate(opts: MigrateOptions): Promise<void> {
  assert.defined(opts, 'migrate: options required');
  assert.defined(opts.sqlClient, 'migrate: sqlClient required');
  return runMigrationSerially(() => migrateInner(opts));
}

async function migrateInner(opts: MigrateOptions): Promise<void> {
  const schema = resolveSchema(opts.schema);
  const { sqlClient } = opts;
  const nowMs = opts.now();
  const engine = getUnderlyingSqlClient(sqlClient);
  await installPostgresSqliteCompat({ sqlClient: engine });
  await applyMatchmakingSchema(engine);
  await recordSchemaFingerprint(sqlClient, schema, nowMs);
}
