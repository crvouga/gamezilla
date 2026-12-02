import type {
  Pool,
  PoolClient,
  QueryResult,
} from '@pkgs/sql-client-postgres-shared-ts/pg-types';

export type PinnedQuery = (
  text: string,
  values?: unknown[]
) => Promise<QueryResult>;

export type QueryCallback = (err: Error | undefined, result: unknown) => void;

export type PoolConnectCallback = (
  err: Error | undefined,
  client: PoolClient | undefined,
  done: (release?: boolean | (() => void)) => void
) => void;

export function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

export function completeQuery(
  run: Promise<unknown>,
  callback?: QueryCallback
): Promise<unknown> | undefined {
  if (typeof callback === 'function') {
    void run
      .then((result) => callback(undefined, result))
      .catch((err: unknown) => {
        callback(toError(err), undefined);
      });
    return undefined;
  }
  return run;
}

export function connectPoolSync(checkout: () => PoolClient): Pool['connect'] {
  function connect(): Promise<PoolClient>;
  function connect(callback: PoolConnectCallback): void;
  function connect(
    callback?: PoolConnectCallback
  ): Promise<PoolClient> | undefined {
    if (typeof callback === 'function') {
      callback(undefined, checkout(), () => undefined);
      return undefined;
    }
    return Promise.resolve(checkout());
  }
  return connect;
}

export function connectPoolAsync(
  checkout: () => Promise<PoolClient>
): Pool['connect'] {
  function connect(): Promise<PoolClient>;
  function connect(callback: PoolConnectCallback): void;
  function connect(
    callback?: PoolConnectCallback
  ): Promise<PoolClient> | undefined {
    if (typeof callback === 'function') {
      void checkout().then(
        (client) => callback(undefined, client, () => client.release()),
        (error: unknown) => callback(toError(error), undefined, () => undefined)
      );
      return undefined;
    }
    return checkout();
  }
  return connect;
}
