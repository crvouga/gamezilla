import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { assertNamespacedKeyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  assertKvRecord,
  parseKvRecordFromUnknown,
} from '@pkgs/kv-root-shared-ts/assert-kv-record';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { KvImplPostgresTx } from './impl-postgres-tx';
import { reconcileKvPostgres } from './reconcile-postgres';

function isUndefinedKvTableError(error: unknown): boolean {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42P01'
  ) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return /no such table|does not exist/i.test(msg);
}

export class KvImplPostgres implements Kv {
  constructor(
    private readonly sqlClient: SqlClient,
    private readonly now: () => number
  ) {}

  static async open(args: {
    sqlClient: SqlClient;
    logger: Logger;
    now: () => number;
    skipReconcileIfPresent?: boolean;
  }): Promise<KvImplPostgres> {
    if (args.skipReconcileIfPresent) {
      try {
        await args.sqlClient.query(
          sql<{ one: number }>`SELECT 1 AS one FROM kv LIMIT 1`
        );
        return new KvImplPostgres(args.sqlClient, args.now);
      } catch (error) {
        if (!isUndefinedKvTableError(error)) throw error;
      }
    }
    await KvImplPostgres.reconcile(args);
    return new KvImplPostgres(args.sqlClient, args.now);
  }

  static async reconcile(args: {
    sqlClient: SqlClient;
    logger: Logger;
  }): Promise<void> {
    await reconcileKvPostgres(args.sqlClient, args.logger, {
      skipAdvisoryLock: true,
      alreadyInTransaction: false,
    });
  }

  async get(key: Keyword): Promise<KvRecord | null> {
    assertKvKey(key);
    const rows = await this.sqlClient.query(
      sql<{ value: unknown }>`
        SELECT value FROM kv
        WHERE key = ${key} AND deleted_at IS NULL`
    );
    const first = rows[0];
    if (first === null || first === undefined) return null;
    return parseKvRecordFromUnknown(
      hotAssert(),
      first.value,
      'kv postgres get'
    );
  }

  async put(key: Keyword, value: KvRecord): Promise<void> {
    assertKvKey(key);
    assertKvRecord(hotAssert(), value, 'kv postgres put');
    const iso = new Date(this.now()).toISOString();
    const payload = JSON.stringify(value);
    const updated = await this.sqlClient.run(
      sql<void>`
        UPDATE kv
        SET value = ${payload}, updated_at = ${iso}, deleted_at = NULL
        WHERE key = ${key}`
    );
    if (updated.changes > 0) return;
    await this.sqlClient.run(
      sql<void>`
        INSERT INTO kv (id, key, value, created_at, updated_at, deleted_at)
        VALUES (${key}, ${key}, ${payload}, ${iso}, ${iso}, ${null})`
    );
  }

  async zap(key: Keyword): Promise<void> {
    assertKvKey(key);
    const iso = new Date(this.now()).toISOString();
    await this.sqlClient.run(
      sql<void>`
        UPDATE kv
        SET deleted_at = ${iso}, updated_at = ${iso}
        WHERE key = ${key} AND deleted_at IS NULL`
    );
  }

  async tx<T>(fn: (tx: Kv) => Promise<T>): Promise<T> {
    return this.sqlClient.transaction(async (sqlTx) => {
      const adapter = new KvImplPostgresTx(sqlTx, this.now);
      return fn(adapter);
    });
  }
}

function assertKvKey(key: string): asserts key is Keyword {
  assertNamespacedKeyword(hotAssert(), key);
}
