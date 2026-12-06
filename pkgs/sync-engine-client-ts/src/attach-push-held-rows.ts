import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import type {
  QueryChannelsCtx,
  QueryContract,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  TopicMap,
  TopicMapCtx,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import {
  subscribeTables,
  topicsFromHeldRows,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';

function isLiveRow(row: QueryRow): boolean {
  return row['deleted_at'] == null;
}

async function loadLiveRows(
  db: SqlClient,
  tables: readonly string[]
): Promise<Record<string, QueryRow[]>> {
  const valid = tables.filter((table) =>
    /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)
  );
  const entries = await mapSqlPerTable(valid, async (table) => {
    const rows = await db.query(sql<QueryRow>`
      SELECT * FROM ${ident(table)}
      WHERE deleted_at IS NULL
    `);
    return [table, rows.filter(isLiveRow)] as const;
  });
  const out: Record<string, QueryRow[]> = {};
  for (const [table, live] of entries) {
    if (live.length > 0) out[table] = live;
  }
  return out;
}

function hydratesOf(query: QueryContract | undefined): readonly string[] {
  if (query === undefined || isResultQuery(query)) return [];
  return query.hydrates;
}

function collectSubscribeHydrates(
  active: readonly { readonly name: string }[],
  queryRegistry: QueryRegistry,
  subTables: ReadonlySet<string>
): string[] {
  const tableUnion = new Set<string>();
  for (const sub of active) {
    const query = queryRegistry[sub.name];
    for (const t of hydratesOf(query)) {
      if (subTables.has(t)) tableUnion.add(t);
    }
  }
  return [...tableUnion];
}

function entryTopicsForSub(args: {
  readonly query: QueryContract;
  readonly params: Readonly<Record<string, unknown>>;
  readonly channelsCtx: QueryChannelsCtx;
  readonly defaultEntryChannel:
    | ((params: unknown, ctx: QueryChannelsCtx) => readonly Topic[])
    | undefined;
}): readonly Topic[] {
  if (args.query.entryChannel === false) return [];
  return (
    args.query.entryChannel?.(args.params, args.channelsCtx) ??
    args.defaultEntryChannel?.(args.params, args.channelsCtx) ??
    []
  );
}

function liveRowsForQuery(
  hydrates: readonly string[],
  subTables: ReadonlySet<string>,
  allLive: Readonly<Record<string, QueryRow[]>>
): Record<string, QueryRow[]> {
  const liveRowsByTable: Record<string, QueryRow[]> = {};
  for (const table of hydrates) {
    if (!subTables.has(table)) continue;
    const rows = allLive[table];
    if (rows !== undefined) liveRowsByTable[table] = rows;
  }
  return liveRowsByTable;
}

export async function deriveScopeRowTopics(args: {
  readonly db: SqlClient;
  readonly queryRegistry: QueryRegistry;
  readonly topicMap: TopicMap | undefined;
  readonly defaultEntryChannel:
    | ((params: unknown, ctx: QueryChannelsCtx) => readonly Topic[])
    | undefined;
  readonly channelsCtx: QueryChannelsCtx;
  readonly active: readonly {
    readonly scope: string;
    readonly name: string;
    readonly params: Readonly<Record<string, unknown>>;
  }[];
}): Promise<Map<string, readonly Topic[]>> {
  const result = new Map<string, readonly Topic[]>();
  if (args.topicMap === undefined) return result;

  const mapCtx: TopicMapCtx = {
    actorId: args.channelsCtx.actorId,
    deviceId: '',
    accountId: null,
    isAnon: false,
  };

  const subTables = subscribeTables(args.topicMap);
  const driving = collectSubscribeHydrates(
    args.active,
    args.queryRegistry,
    subTables
  );
  const allLive =
    driving.length > 0 ? await loadLiveRows(args.db, [...subTables]) : {};

  for (const sub of args.active) {
    const query = args.queryRegistry[sub.name];
    if (query === undefined) {
      result.set(sub.scope, []);
      continue;
    }
    result.set(
      sub.scope,
      topicsFromHeldRows({
        topicMap: args.topicMap,
        liveRowsByTable: liveRowsForQuery(
          hydratesOf(query),
          subTables,
          allLive
        ),
        held: allLive,
        entryTopics: entryTopicsForSub({
          query,
          params: sub.params,
          channelsCtx: args.channelsCtx,
          defaultEntryChannel: args.defaultEntryChannel,
        }),
        ctx: mapCtx,
      })
    );
  }
  return result;
}
