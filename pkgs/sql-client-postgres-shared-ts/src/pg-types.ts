export type QueryResultRow = Record<string, unknown>;

export type QueryResult<R extends QueryResultRow = QueryResultRow> = {
  rows?: R[] | null | undefined;
  fields?: readonly { name: string; dataTypeID: number }[];
  rowCount: number | null;
};

// biome-ignore lint/suspicious/noExplicitAny: mirrors node-postgres query overloads
export type PgQueryFn = (...args: any[]) => any;

export type PoolConnectCallback = (
  err: Error | undefined,
  client: PoolClient | undefined,
  done: (release?: boolean | (() => void)) => void
) => void;

export type PoolClient = {
  query: PgQueryFn;
  release: (err?: Error | boolean) => void;
};

export type Client = {
  query: PgQueryFn;
  connect: () => Promise<void>;
  end: () => Promise<void>;
  readonly pipeline?: boolean;
};

export type Pool = {
  query: PgQueryFn;
  connect: {
    (): Promise<PoolClient>;
    (
      callback: (
        err: Error | undefined,
        client: PoolClient | undefined,
        done: (release?: boolean | (() => void)) => void
      ) => void
    ): void;
  };
  end: () => Promise<void>;
  totalCount?: number;
};

export type ClientBase = Client;
