import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { QueryCtx, QueryDef, QueryDefInput } from './queries-types';
import { DEFAULT_QUERY_LIMIT } from './queries-types';
import { emptyObjectSchema, parseStandardSchema } from './standard-schema';
import type { QueryRow } from './v2';

export function defineQuery<P = Record<string, never>>(
  q: QueryDefInput<P>
): QueryDef<P> {
  const limitIsDefault = q.limit === undefined;
  const limit = q.limit ?? DEFAULT_QUERY_LIMIT;
  assert.ok(
    Number.isFinite(limit) && limit > 0,
    `Query ${q.name}: hard limit must be a positive number`
  );
  let resolvedHydrates: string[] | null = null;

  const baseParams =
    q.params ??
    (emptyObjectSchema as unknown as NonNullable<QueryDef<P>['params']>);

  const def: QueryDef<P> = {
    ...q,
    limit,
    limitIsDefault,
    params: baseParams,
    get hydrates() {
      return resolvedHydrates ?? [];
    },
    async run(ctx, params) {
      const tables = await q.run(ctx, params);
      const keys = Object.keys(tables).sort();
      assert.ok(keys.length > 0, `Query ${q.name}: run must return table keys`);
      if (resolvedHydrates === null) {
        resolvedHydrates = keys;
      } else {
        const expected = [...resolvedHydrates].sort().join('\0');
        const got = keys.join('\0');
        assert.ok(
          expected === got,
          `Query ${q.name}: run keys [${keys.join(',')}] !== hydrates [${resolvedHydrates.join(',')}]`
        );
      }
      return tables as Readonly<Record<string, readonly QueryRow[]>>;
    },
  };
  return def;
}

const resolveStubCtx: QueryCtx = {
  db: {
    query: async () => [],
  },
  env: {
    actorId: 'actor_resolve',
    deviceId: 'device_resolve',
    accountId: null,
    isAnon: false,
    now: () => new Date(0),
  },
};

export async function resolveQueryStubParams(
  query: QueryDef<unknown>
): Promise<unknown> {
  const paramsSchema = query.params ?? emptyObjectSchema;
  const empty = await parseStandardSchema(paramsSchema, {});
  if (empty.ok) return empty.value;
  if (query.sampleParams !== undefined) {
    const stubbed = await parseStandardSchema(paramsSchema, query.sampleParams);
    if (stubbed.ok) return stubbed.value;
  }
  throw new Error(
    `Query ${query.name}: params schema rejects {} and sampleParams is missing or invalid — add sampleParams`
  );
}

export async function resolveQueryHydrates(
  query: QueryDef<unknown>
): Promise<readonly string[]> {
  if (query.hydrates.length > 0) return query.hydrates;
  const resolved = await resolveQueryStubParams(query);
  await query.run(resolveStubCtx, resolved);
  return query.hydrates;
}

export class RetryableQueryError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfterMs: number,
    message: string
  ) {
    super(message);
    this.name = 'RetryableQueryError';
  }
}

export type QueryRetryNotice = {
  readonly code: string;
  readonly retryAfterMs: number;
};
