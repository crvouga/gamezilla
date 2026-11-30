import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { QueryChannelsCtx } from './push-payload';
import type { QueryRow } from './v2';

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

export type QueryDef<P = unknown> = {
  readonly name: string;
  readonly run: QueryRun<P>;
  readonly limit?: number;
  readonly limitIsDefault?: boolean;
  readonly params?: StandardSchemaV1<unknown, P>;
  readonly sampleParams?: P;
  readonly authorize?: QueryAuthorize<P>;
  readonly allowAnon?: boolean;
  readonly entryChannel?: QueryEntryChannel<P> | false;
  readonly hydrates: readonly string[];
};

export type QueryDefInput<P = unknown> = Omit<
  QueryDef<P>,
  'hydrates' | 'limitIsDefault'
> & {
  readonly run: QueryRun<P>;
};

export type QueryRegistry = Readonly<Record<string, QueryDef<unknown>>>;
