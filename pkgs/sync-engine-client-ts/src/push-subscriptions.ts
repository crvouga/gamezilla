import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { QueryChannelsCtx } from '@pkgs/sync-engine-shared-ts/push-payload';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import { subscribeTables } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { PushMessage, QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import type { MergeApplierDeps } from './merge';
import type { SubscriptionRuntime } from './subscription-runtime';

export type AttachPushOptions = {
  readonly pubsub: PubSub;
  readonly runtime: SubscriptionRuntime;
  readonly queryRegistry: QueryRegistry;
  readonly getChannelsCtx: () => QueryChannelsCtx;
  readonly remakePubSub: () => PubSub;
  readonly db: SqlClient;
  readonly timers: Timers;
  readonly now: () => number;
  readonly rowImageFanout?: boolean;
  readonly getMergeDeps?: () => MergeApplierDeps;
  readonly onBindTopicRefresh?: (refresh: () => void) => void;
  readonly onTablesChanged?: (
    listener: (tables: ReadonlySet<string>) => void
  ) => () => void;
  readonly onPubSubChanged?: (pubsub: PubSub) => void;
  readonly topicMap?: TopicMap;
  readonly defaultEntryChannel?: (
    params: unknown,
    ctx: QueryChannelsCtx
  ) => readonly Topic[];
  readonly canSubscribe?: (topic: Topic, ctx: QueryChannelsCtx) => boolean;
};

export type PushSubscriptions = {
  readonly options: AttachPushOptions;
  readonly timers: Timers;
  pubsub: PubSub;
  disposed: boolean;
  lastStatus: PubSubStatus;
  unbindStatus: (() => void) | null;
  readonly topicUnsubs: Map<Topic, () => void>;
  readonly topicToScopes: Map<Topic, Set<string>>;
  readonly pendingTopicPushSeqs: Map<Topic, string>;
  readonly pendingPeerShows: Map<Topic, Array<(shown: boolean) => void>>;
  readonly scopeRowTopics: Map<string, readonly Topic[]>;
  readonly subscribeTables: ReadonlySet<string>;
  readonly disposers: Array<() => void>;
  lastTopicKey: string;
  membershipRemakePending: boolean;
  remakeFlushInFlight: boolean;
  remakeFlushQueued: boolean;
};

export function createPushSubscriptions(
  options: AttachPushOptions
): PushSubscriptions {
  return {
    options,
    timers: options.timers,
    pubsub: options.pubsub,
    disposed: false,
    lastStatus: options.pubsub.status(),
    unbindStatus: null,
    topicUnsubs: new Map(),
    topicToScopes: new Map(),
    pendingTopicPushSeqs: new Map(),
    pendingPeerShows: new Map(),
    scopeRowTopics: new Map(),
    subscribeTables:
      options.topicMap !== undefined
        ? subscribeTables(options.topicMap)
        : new Set(),
    disposers: [],
    lastTopicKey: '',
    membershipRemakePending: false,
    remakeFlushInFlight: false,
    remakeFlushQueued: false,
  };
}

function parsePushTables(value: unknown): readonly string[] | undefined {
  if (value === undefined || !Array.isArray(value)) return undefined;
  const tables: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0) tables.push(item);
  }
  return tables.length > 0 ? tables : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTableRows(rows: unknown): QueryRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row): row is QueryRow => isRecord(row));
}

function parsePushRows(
  value: unknown
): Readonly<Record<string, readonly QueryRow[]>> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, QueryRow[]> = {};
  for (const [table, rows] of Object.entries(value)) {
    const parsed = parseTableRows(rows);
    if (parsed.length > 0) out[table] = parsed;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseOptimistic(value: unknown): true | undefined {
  return value === true ? true : undefined;
}

function parseCheckpoint(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function parsePush(data: unknown): PushMessage | null {
  if (!isRecord(data)) return null;
  const pushSeq = data['pushSeq'];
  if (typeof pushSeq !== 'string' || pushSeq.length === 0) return null;
  const tables = parsePushTables(data['tables']);
  const rows = parsePushRows(data['rows']);
  const optimistic = parseOptimistic(data['optimistic']);
  const checkpoint = parseCheckpoint(data['checkpoint']);
  return {
    pushSeq,
    ...(optimistic !== undefined ? { optimistic } : {}),
    ...(tables !== undefined ? { tables } : {}),
    ...(rows !== undefined ? { rows } : {}),
    ...(checkpoint !== undefined ? { checkpoint } : {}),
  };
}

export function filterScopesByTables(
  bag: PushSubscriptions,
  scopes: ReadonlySet<string>,
  tables: readonly string[] | undefined
): Set<string> {
  if (tables === undefined || tables.length === 0) return new Set(scopes);
  const tableSet = new Set(tables);
  const out = new Set<string>();
  for (const sub of bag.options.runtime.listActive()) {
    if (!scopes.has(sub.scope)) continue;
    const query = bag.options.queryRegistry[sub.name];
    if (query === undefined) continue;
    const sources = isResultQuery(query)
      ? (bag.options.runtime.sourcesOf(sub.scope) ?? query.sources)
      : query.hydrates;
    if (sources.length === 0 || sources.some((table) => tableSet.has(table))) {
      out.add(sub.scope);
    }
  }
  return out;
}

export function resultScopesAmong(
  bag: PushSubscriptions,
  scopes: ReadonlySet<string>
): Set<string> {
  const out = new Set<string>();
  for (const sub of bag.options.runtime.listActive()) {
    if (!scopes.has(sub.scope)) continue;
    const query = bag.options.queryRegistry[sub.name];
    if (query !== undefined && isResultQuery(query)) out.add(sub.scope);
  }
  return out;
}
