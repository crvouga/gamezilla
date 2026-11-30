import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { QueryChannelsCtx } from '@pkgs/sync-engine-shared-ts/push-payload';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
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
  /**
   * Whether the broker can ever grant this person `topic`. A held row names
   * every topic its change is published to, including other people's; a
   * broker refuses those on every connect, and a session with one refused
   * topic never settles. Omitted: every topic a row or query names is
   * subscribed.
   */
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
  /** Pushes heard per topic, each shown once its refetch is swept in. */
  readonly pendingPeerShows: Map<Topic, Array<(shown: boolean) => void>>;
  /** Row-derived topics per scope (live projection after merge). */
  readonly scopeRowTopics: Map<string, readonly Topic[]>;
  /** Tables with `subscribeTopics` — local writes resync held-row topics. */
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

function parsePushRows(
  value: unknown
): Readonly<Record<string, readonly QueryRow[]>> | undefined {
  if (value === undefined || value === null || typeof value !== 'object') {
    return undefined;
  }
  if (Array.isArray(value)) return undefined;
  const out: Record<string, QueryRow[]> = {};
  for (const [table, rows] of Object.entries(
    value as Record<string, unknown>
  )) {
    if (!Array.isArray(rows)) continue;
    const parsed: QueryRow[] = [];
    for (const row of rows) {
      if (row !== null && typeof row === 'object' && !Array.isArray(row)) {
        parsed.push(row as QueryRow);
      }
    }
    if (parsed.length > 0) out[table] = parsed;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parsePush(data: unknown): PushMessage | null {
  if (data === null || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const pushSeq = record['pushSeq'];
  if (typeof pushSeq !== 'string' || pushSeq.length === 0) return null;
  const tables = parsePushTables(record['tables']);
  const rows = parsePushRows(record['rows']);
  const optimistic =
    record['optimistic'] === true ? (true as const) : undefined;
  const checkpoint = record['checkpoint'];
  return {
    pushSeq,
    ...(optimistic !== undefined ? { optimistic } : {}),
    ...(tables !== undefined ? { tables } : {}),
    ...(rows !== undefined ? { rows } : {}),
    ...(typeof checkpoint === 'string' && checkpoint.length > 0
      ? { checkpoint }
      : {}),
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
    // Client never runs defineQuery.run locally, so hydrates stay [] until
    // eagerly resolved. Unresolved → cannot prove non-overlap; wake the scope
    // or table-filtered OOB pushes (e.g. outbox notifications) are dropped.
    if (
      query.hydrates.length === 0 ||
      query.hydrates.some((table) => tableSet.has(table))
    ) {
      out.add(sub.scope);
    }
  }
  return out;
}
