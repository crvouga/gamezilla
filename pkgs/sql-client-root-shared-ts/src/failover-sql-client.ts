import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { PreparedStatement, RunResult, SqlClient } from './interface';
import { classifyLocalStorageFailure } from './local-storage-failure';

export type FailoverTimers = {
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
};

export type ResettableSqlClient = SqlClient & {
  readonly resetDatabase?: () => Promise<void>;
  readonly onChanged?: (listener: () => void) => () => void;
};

export type FailoverSqlClientOptions = {
  readonly primary: ResettableSqlClient;
  readonly openFallback: (reason: unknown) => Promise<SqlClient>;
  readonly prepareFallback?: (fallback: SqlClient) => Promise<void>;
  readonly onFailover?: (reason: unknown) => void;
  // Receives a throw from onFailover, which never fails the failover itself.
  readonly onFailoverHookError?: (error: unknown) => void;
  readonly deadline?: { readonly timers: FailoverTimers; readonly ms: number };
};

export type FailoverSqlClient = ResettableSqlClient & {
  readonly failedOver: () => boolean;
};

type Backend = {
  readonly client: SqlClient;
  readonly fallback: boolean;
  readonly generation: number;
  switching?: Promise<void>;
};

function closedDatabase(): Error {
  return new Error('Local database is closed');
}

function timeoutError(ms: number): Error {
  const error = new Error(`local database did not respond within ${ms}ms`);
  error.name = 'RpcTimeoutError';
  return error;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

type ErrorOrigins = {
  readonly fromClient: WeakSet<object>;
  readonly fromCaller: WeakSet<object>;
};

async function tagClientError<T>(
  origins: ErrorOrigins,
  work: Promise<T>
): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isObject(error)) origins.fromClient.add(error);
    throw error;
  }
}

function trackedTransaction(origins: ErrorOrigins, tx: SqlClient): SqlClient {
  const tracked: SqlClient = {
    connect: () => tx.connect(),
    disconnect: () => tx.disconnect(),
    query: (query) => tagClientError(origins, tx.query(query)),
    run: (query) => tagClientError(origins, tx.run(query)),
    prepare: (query) => tx.prepare(query),
    transaction: (inner) => inner(tracked),
  };
  return tracked;
}

async function runCallerBody<T>(
  origins: ErrorOrigins,
  tx: SqlClient,
  body: (tx: SqlClient) => Promise<T>
): Promise<T> {
  try {
    return await body(trackedTransaction(origins, tx));
  } catch (error) {
    if (isObject(error) && !origins.fromClient.has(error)) {
      origins.fromCaller.add(error);
    }
    throw error;
  }
}

class Failover {
  private current: Backend;
  private generation = 0;
  private closing: Promise<void> | undefined;
  private readonly origins: ErrorOrigins = {
    fromClient: new WeakSet(),
    fromCaller: new WeakSet(),
  };

  constructor(private readonly options: FailoverSqlClientOptions) {
    this.current = {
      client: options.primary,
      fallback: false,
      generation: this.generation,
    };
  }

  failedOver = (): boolean => this.current.fallback;

  private requireOpen(generation: number): void {
    if (generation !== this.generation) throw closedDatabase();
  }

  private within<T>(work: Promise<T>): Promise<T> {
    const { deadline } = this.options;
    if (deadline === undefined) return work;
    const { timers, ms } = deadline;
    return new Promise<T>((resolve, reject) => {
      const handle = timers.setTimeout(() => reject(timeoutError(ms)), ms);
      work.then(
        (value) => {
          timers.clearTimeout(handle);
          resolve(value);
        },
        (error: unknown) => {
          timers.clearTimeout(handle);
          reject(error);
        }
      );
    });
  }

  private async openReadyFallback(reason: unknown): Promise<SqlClient> {
    const client = await this.options.openFallback(reason);
    try {
      await this.options.prepareFallback?.(client);
    } catch (error) {
      await client.disconnect().catch(() => undefined);
      throw error;
    }
    return client;
  }

  private install(client: SqlClient, replaced: Backend): void {
    if (replaced.generation !== this.generation) {
      void client.disconnect().catch(() => undefined);
      throw closedDatabase();
    }
    const previous = this.current;
    this.current = { client, fallback: true, generation: this.generation };
    void previous.client.disconnect().catch(() => undefined);
  }

  private failOver(from: Backend, reason: unknown): Promise<void> {
    this.requireOpen(from.generation);
    if (this.current !== from) return Promise.resolve();
    from.switching ??= this.openReadyFallback(reason)
      .then((client) => {
        this.install(client, from);
        try {
          this.options.onFailover?.(reason);
        } catch (hookError) {
          this.options.onFailoverHookError?.(hookError);
        }
      })
      .finally(() => {
        delete from.switching;
      });
    return from.switching;
  }

  private async storageLost(
    backend: Backend,
    error: unknown
  ): Promise<boolean> {
    const kind = classifyLocalStorageFailure(error);
    if (kind !== 'unknown') return kind === 'storage';
    try {
      await this.within(
        backend.client.query(sql<{ ok: number }>`SELECT 1 AS ok`)
      );
      return false;
    } catch {
      return true;
    }
  }

  guarded = async <T>(work: (client: SqlClient) => Promise<T>): Promise<T> => {
    const backend = this.current;
    this.requireOpen(backend.generation);
    if (backend.fallback) return work(backend.client);
    try {
      return await this.within(work(backend.client));
    } catch (error) {
      this.requireOpen(backend.generation);
      if (isObject(error) && this.origins.fromCaller.has(error)) throw error;
      if (!(await this.storageLost(backend, error))) throw error;
      await this.failOver(backend, error);
      this.requireOpen(backend.generation);
      return work(this.current.client);
    }
  };

  private async reopen(client: SqlClient, fallback: boolean): Promise<Backend> {
    const generation = this.generation;
    await this.closing;
    this.requireOpen(generation);
    if (this.closing !== undefined) {
      this.current = { client, fallback, generation };
      this.closing = undefined;
    }
    return this.current;
  }

  connect = async (): Promise<void> => {
    const backend =
      this.closing !== undefined
        ? await this.reopen(this.options.primary, false)
        : this.current;
    this.requireOpen(backend.generation);
    try {
      await this.within(backend.client.connect());
    } catch (error) {
      if (backend.fallback) throw error;
      await this.failOver(backend, error);
    }
  };

  disconnect = (): Promise<void> => {
    const { client } = this.current;
    this.generation += 1;
    this.closing ??= Promise.resolve()
      .then(() => client.disconnect())
      .catch(() => undefined);
    return this.closing;
  };

  transaction = <T>(body: (tx: SqlClient) => Promise<T>): Promise<T> =>
    this.guarded((client) =>
      client.transaction((tx) => runCallerBody(this.origins, tx, body))
    );

  prepare = <T extends Record<string, unknown>>(
    query: Sql<T>
  ): PreparedStatement<T> => {
    let bound: { backend: Backend; statement: PreparedStatement<T> } | null =
      null;
    const statementFor = (client: SqlClient): PreparedStatement<T> => {
      if (bound?.backend !== this.current) {
        bound = { backend: this.current, statement: client.prepare(query) };
      }
      return bound.statement;
    };
    return {
      query: (params) =>
        this.guarded((client) => statementFor(client).query(params)),
      run: (params) =>
        this.guarded((client) => statementFor(client).run(params)),
    };
  };

  resetDatabase = async (): Promise<void> => {
    const current = this.current;
    const backend =
      this.closing !== undefined
        ? await this.reopen(current.client, current.fallback)
        : current;
    this.requireOpen(backend.generation);
    try {
      if (backend.fallback) {
        this.install(await this.openReadyFallback(undefined), backend);
        return;
      }
      await this.within(
        this.options.primary.resetDatabase?.() ?? Promise.resolve()
      );
    } catch (error) {
      if (backend.fallback) throw error;
      await this.failOver(backend, error);
    }
  };

  onChanged = (listener: () => void): (() => void) => {
    const unsubscribe = this.options.primary.onChanged?.(() => {
      if (!this.current.fallback && this.closing === undefined) listener();
    });
    return () => unsubscribe?.();
  };
}

export function createFailoverSqlClient(
  options: FailoverSqlClientOptions
): FailoverSqlClient {
  const core = new Failover(options);
  const { primary } = options;
  return {
    failedOver: core.failedOver,
    connect: core.connect,
    disconnect: core.disconnect,
    query: <T extends Record<string, unknown>>(query: Sql<T>) =>
      core.guarded((client) => client.query(query)),
    run: (query: Sql<unknown>): Promise<RunResult> =>
      core.guarded((client) => client.run(query)),
    transaction: core.transaction,
    prepare: core.prepare,
    ...(primary.resetDatabase !== undefined
      ? { resetDatabase: core.resetDatabase }
      : {}),
    ...(primary.onChanged !== undefined ? { onChanged: core.onChanged } : {}),
  };
}
