import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { ResultQueryDef } from './result-query';
import type { QueryRow } from './v2';

export type QueryChannelsCtx = {
  readonly actorId: string;
};

export const DEFAULT_QUERY_LIMIT = 2000;

export type QueryCtx = {
  readonly db: {
    readonly query: (query: Sql<unknown>) => Promise<QueryRow[]>;
  };
  readonly env: {
    readonly actorId: string;
    readonly deviceId: string;
    readonly accountId: string | null;
    readonly isAnon: boolean;
    readonly now: () => Date;
    readonly authenticatedAtMs?: number;
  };
};

type QueryAuthorize<P> = {
  bivarianceHack(ctx: QueryCtx, params: P): Promise<boolean>;
}['bivarianceHack'];

type QueryRun<P> = {
  bivarianceHack(
    ctx: QueryCtx,
    params: P
  ): Promise<Readonly<Record<string, readonly QueryRow[]>>>;
}['bivarianceHack'];

type QueryEntryChannel<P> = {
  bivarianceHack(params: P, ctx: QueryChannelsCtx): Topic[];
}['bivarianceHack'];

type QueryRead<P, Row extends Record<string, unknown>> = {
  bivarianceHack(params: P): Sql<Row>;
}['bivarianceHack'];

export type QueryDef<
  P = unknown,
  Row extends Record<string, unknown> = Record<string, unknown>,
> = {
  readonly storage: 'entities';
  readonly authority: 'server';
  readonly name: string;
  readonly run: QueryRun<P>;
  readonly limit?: number;
  readonly limitIsDefault?: boolean;
  readonly params?: StandardSchemaV1<unknown, P>;
  readonly sampleParams?: P;
  readonly authorize?: QueryAuthorize<P>;
  readonly allowAnon?: boolean;
  readonly entryChannel?: QueryEntryChannel<P> | false;
  readonly sharedCacheTopic?: Topic;
  readonly hydrates: readonly string[];
  readonly read?: QueryRead<P, Row>;
};

export type QueryDefInput<
  P = unknown,
  Row extends Record<string, unknown> = Record<string, unknown>,
> = Omit<
  QueryDef<P, Row>,
  'hydrates' | 'limitIsDefault' | 'storage' | 'authority'
> & {
  readonly run: QueryRun<P>;
};

export type ReadableQueryDef<
  P = unknown,
  Row extends Record<string, unknown> = Record<string, unknown>,
> = QueryDef<P, Row> & { readonly read: QueryRead<P, Row> };

export type QueryContract =
  | QueryDef<unknown>
  | ResultQueryDef<string, unknown, unknown>;

export type QueryRegistry = Readonly<Record<string, QueryContract>>;

export function isResultQuery(
  def: QueryContract
): def is ResultQueryDef<string, unknown, unknown> {
  return def.storage === 'result';
}

export type ObservableQuery =
  | ReadableQueryDef<unknown, Record<string, unknown>>
  | ResultQueryDef<string, unknown, unknown>;

export type QueryParams<D> =
  D extends ResultQueryDef<string, infer P, unknown>
    ? P
    : D extends ReadableQueryDef<infer P, Record<string, unknown>>
      ? P
      : never;

export type QueryValue<D> =
  D extends ResultQueryDef<string, unknown, infer R>
    ? R
    : D extends ReadableQueryDef<unknown, infer Row>
      ? readonly Row[]
      : never;
