import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  PreparedStatement,
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql, Value } from '@pkgs/sql-root-shared-ts/sql';

export type EncodedSqlParam =
  | { readonly t: 'n' }
  | { readonly t: 'i'; readonly v: number }
  | { readonly t: 'd'; readonly v: number }
  | { readonly t: 's'; readonly v: string }
  | { readonly t: 'u'; readonly v: string };

export type NativeSqliteExecuteResult = {
  readonly rows?: readonly unknown[];
  readonly changes?: number;
  readonly lastInsertRowid?: number;
};

export type NativeSqlitePlugin = {
  open(options: { readonly dbName: string }): Promise<{ readonly ok: boolean }>;
  close(options: {
    readonly dbName: string;
  }): Promise<{ readonly ok: boolean }>;
  reset(options: {
    readonly dbName: string;
  }): Promise<{ readonly ok: boolean }>;
  execute(options: {
    readonly dbName: string;
    readonly sql: string;
    readonly paramsJson: string;
    readonly mode: 'query' | 'run';
  }): Promise<NativeSqliteExecuteResult>;
};

export type ResettableCapacitorSqlClient = SqlClient & {
  resetDatabase(): Promise<void>;
};

const NativeSqlite = registerPlugin<NativeSqlitePlugin>('NativeSqlite');

const BASE64_CHUNK = 0x8000;

function encodeBase64(bytes: Uint8Array): string {
  const chunks = Math.ceil(bytes.length / BASE64_CHUNK);
  let binary = '';
  for (let index = 0; index < chunks; index++) {
    const start = index * BASE64_CHUNK;
    const slice = bytes.subarray(start, start + BASE64_CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function decodeBase64(encoded: string): Uint8Array {
  if (encoded.length === 0) return new Uint8Array(0);
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    out[index] = binary.charCodeAt(index);
  }
  return out;
}

export function encodeSqlParam(value: Value): EncodedSqlParam {
  if (value === null || value === undefined) return { t: 'n' };
  if (typeof value === 'boolean') return { t: 'i', v: value ? 1 : 0 };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { t: 'n' };
    return Number.isSafeInteger(value)
      ? { t: 'i', v: value }
      : { t: 'd', v: value };
  }
  if (typeof value === 'string') return { t: 's', v: value };
  if (value instanceof Uint8Array) return { t: 'u', v: encodeBase64(value) };
  throw new Error(`Unsupported bind() argument type: ${typeof value}`);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBlobWrapper(
  value: unknown
): value is { readonly __nativeBlob: string } {
  return (
    isPlainRecord(value) &&
    '__nativeBlob' in value &&
    typeof value['__nativeBlob'] === 'string' &&
    Object.keys(value).length === 1
  );
}

function decodeRow(raw: unknown): Record<string, unknown> {
  if (!isPlainRecord(raw)) {
    throw new Error('Native SQLite query returned a value that is not a row');
  }
  let hasBlob = false;
  for (const val of Object.values(raw)) {
    if (isBlobWrapper(val)) {
      hasBlob = true;
      break;
    }
  }
  if (!hasBlob) return raw;
  const decoded: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    decoded[key] = isBlobWrapper(val) ? decodeBase64(val.__nativeBlob) : val;
  }
  return decoded;
}

function isRowList<T extends Record<string, unknown>>(
  rows: readonly unknown[]
): rows is T[] {
  return rows.every(isPlainRecord);
}

function parseDecodedRows<T extends Record<string, unknown>>(
  rawRows: readonly unknown[]
): T[] {
  const decoded = rawRows.map(decodeRow);
  if (!isRowList<T>(decoded)) {
    throw new Error('Native SQLite query returned a value that is not a row');
  }
  return decoded;
}

class NativeSqliteClient implements ResettableCapacitorSqlClient {
  private tail: Promise<void> = Promise.resolve();
  private txDepth = 0;

  private readonly txClient: SqlClient;

  constructor(
    private readonly dbName: string,
    private readonly plugin: NativeSqlitePlugin
  ) {
    this.txClient = {
      connect: () => Promise.resolve(),
      disconnect: () => Promise.resolve(),
      query: <T extends Record<string, unknown>>(q: Sql<T>) =>
        this.execQuery<T>(q.sql, q.values),
      run: (q: Sql<unknown>) => this.execRun(q.sql, q.values),
      prepare: <T extends Record<string, unknown>>(
        q: Sql<T>
      ): PreparedStatement<T> => ({
        query: (params?: Value[]) =>
          this.execQuery<T>(q.sql, params ?? q.values),
        run: (params?: Value[]) => this.execRun(q.sql, params ?? q.values),
      }),
      transaction: <T>(fn: (nested: SqlClient) => Promise<T>) =>
        this.runNestedTransaction(fn),
    };
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn, fn);
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async execQuery<T extends Record<string, unknown>>(
    statement: string,
    values: readonly Value[]
  ): Promise<T[]> {
    const paramsJson = JSON.stringify(values.map(encodeSqlParam));
    const result = await this.plugin.execute({
      dbName: this.dbName,
      sql: statement,
      paramsJson,
      mode: 'query',
    });
    return parseDecodedRows<T>(result.rows ?? []);
  }

  private async execRun(
    statement: string,
    values: readonly Value[]
  ): Promise<RunResult> {
    const paramsJson = JSON.stringify(values.map(encodeSqlParam));
    const result = await this.plugin.execute({
      dbName: this.dbName,
      sql: statement,
      paramsJson,
      mode: 'run',
    });
    return {
      changes: Number(result.changes ?? 0),
      lastInsertRowid: Number(result.lastInsertRowid ?? 0),
    };
  }

  private async runNestedTransaction<T>(
    fn: (tx: SqlClient) => Promise<T>
  ): Promise<T> {
    this.txDepth += 1;
    const sp = `sp_${this.txDepth}`;
    await this.execRun(`SAVEPOINT ${sp}`, []);
    try {
      const result = await fn(this.txClient);
      await this.execRun(`RELEASE SAVEPOINT ${sp}`, []);
      return result;
    } catch (error: unknown) {
      await this.execRun(`ROLLBACK TO SAVEPOINT ${sp}`, []).catch(
        () => undefined
      );
      await this.execRun(`RELEASE SAVEPOINT ${sp}`, []).catch(() => undefined);
      throw error;
    } finally {
      this.txDepth -= 1;
    }
  }

  connect(): Promise<void> {
    return this.runExclusive(async () => {
      await this.plugin.open({ dbName: this.dbName });
    });
  }

  disconnect(): Promise<void> {
    return this.runExclusive(async () => {
      await this.plugin.close({ dbName: this.dbName });
    });
  }

  resetDatabase(): Promise<void> {
    return this.runExclusive(async () => {
      await this.plugin.reset({ dbName: this.dbName });
    });
  }

  query<T extends Record<string, unknown>>(q: Sql<T>): Promise<T[]> {
    return this.runExclusive(() => this.execQuery<T>(q.sql, q.values));
  }

  run(q: Sql<unknown>): Promise<RunResult> {
    return this.runExclusive(() => this.execRun(q.sql, q.values));
  }

  prepare<T extends Record<string, unknown>>(q: Sql<T>): PreparedStatement<T> {
    return {
      query: (params?: Value[]) =>
        this.runExclusive(() => this.execQuery<T>(q.sql, params ?? q.values)),
      run: (params?: Value[]) =>
        this.runExclusive(() => this.execRun(q.sql, params ?? q.values)),
    };
  }

  transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
    return this.runExclusive(async () => {
      await this.execRun('BEGIN', []);
      try {
        const result = await fn(this.txClient);
        await this.execRun('COMMIT', []);
        return result;
      } catch (error: unknown) {
        await this.execRun('ROLLBACK', []).catch(() => undefined);
        throw error;
      }
    });
  }
}

export function createNativeSqliteClient(
  dbName: string,
  plugin: NativeSqlitePlugin = NativeSqlite
): ResettableCapacitorSqlClient {
  return new NativeSqliteClient(dbName, plugin);
}

export function createCapacitorSqlClientFactory():
  | ((dbName: string) => SqlClient)
  | undefined {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios') {
    return undefined;
  }
  return (dbName) => createNativeSqliteClient(dbName);
}
