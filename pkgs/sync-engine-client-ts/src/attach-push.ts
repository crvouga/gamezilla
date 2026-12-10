import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { warnPush } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import { clearRemovedPushApplied } from '@pkgs/sync-engine-shared-ts/push-applied';
import type { QueryChannelsCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { commitPendingPushSeqs, handlePush } from './attach-push-handle';
import { deriveScopeRowTopics } from './attach-push-held-rows';
import type {
  AttachPushOptions,
  PushSubscriptions,
} from './push-subscriptions';
import { createPushSubscriptions } from './push-subscriptions';
import type { ActiveSubscription } from './subscription-runtime';

async function countPendingMutations(db: SqlClient): Promise<number> {
  const rows = await db.query(sql<{ c: number | string }>`
    SELECT COUNT(*) AS c FROM sync_engine_mutations
    WHERE deleted_at IS NULL
  `);
  return Number(rows[0]?.c ?? 0);
}

function scheduleTopicSync(bag: PushSubscriptions): void {
  bag.membershipRemakePending = true;
  void flushTopicSync(bag);
}

async function flushTopicSync(bag: PushSubscriptions): Promise<void> {
  if (bag.disposed || !bag.membershipRemakePending || bag.remakeFlushInFlight) {
    return;
  }
  bag.remakeFlushInFlight = true;
  try {
    if (bag.disposed) return;
    const pending = await countPendingMutations(bag.options.db);
    if (bag.disposed) return;
    if (pending > 0) {
      return;
    }
    await refreshHeldRowTopics(bag);
    if (bag.disposed) return;
    bag.membershipRemakePending = false;
    syncTopics(bag);
  } catch (error) {
    warnPush('[push] held-row topic refresh failed', error);
  } finally {
    bag.remakeFlushInFlight = false;
  }
}

async function refreshHeldRowTopics(bag: PushSubscriptions): Promise<void> {
  const derived = await deriveScopeRowTopics({
    db: bag.options.db,
    queryRegistry: bag.options.queryRegistry,
    topicMap: bag.options.topicMap,
    defaultEntryChannel: bag.options.defaultEntryChannel,
    channelsCtx: bag.options.getChannelsCtx(),
    active: bag.options.runtime.listActive(),
  });
  bag.scopeRowTopics.clear();
  for (const [scope, topics] of derived) {
    bag.scopeRowTopics.set(scope, topics);
  }
}

function entryTopicsFor(
  bag: PushSubscriptions,
  sub: ActiveSubscription,
  ctx: QueryChannelsCtx
): readonly Topic[] {
  const query = bag.options.queryRegistry[sub.name];
  if (query?.entryChannel === false) return [];
  return (
    query?.entryChannel?.(sub.params, ctx) ??
    bag.options.defaultEntryChannel?.(sub.params, ctx) ??
    []
  );
}

function addDesiredScope(
  desired: Map<Topic, Set<string>>,
  topic: Topic,
  scope: string
): void {
  let scopes = desired.get(topic);
  if (scopes === undefined) {
    scopes = new Set();
    desired.set(topic, scopes);
  }
  scopes.add(scope);
}

function collectDesiredTopics(bag: PushSubscriptions): Map<Topic, Set<string>> {
  const ctx = bag.options.getChannelsCtx();
  const desired = new Map<Topic, Set<string>>();
  for (const sub of bag.options.runtime.listActive()) {
    const channels = [
      ...entryTopicsFor(bag, sub, ctx),
      ...(bag.scopeRowTopics.get(sub.scope) ?? []),
    ].filter((topic) => bag.options.canSubscribe?.(topic, ctx) ?? true);
    for (const topic of channels) addDesiredScope(desired, topic, sub.scope);
  }
  return desired;
}

function topicKey(desired: Map<Topic, Set<string>>): string {
  return [...desired.keys()].sort().join('\0');
}

function clearTopicState(bag: PushSubscriptions): void {
  for (const unsub of bag.topicUnsubs.values()) unsub();
  bag.topicUnsubs.clear();
  bag.topicToScopes.clear();
}

function subscribeTopic(bag: PushSubscriptions, topic: Topic): void {
  let tail: Promise<void> = Promise.resolve();
  const unsub = bag.pubsub.subscribe(topic, (data) => {
    tail = tail
      .then(() => handlePush(bag, topic, data))
      .catch((error) => {
        if (!bag.disposed) warnPush('[push] handlePush failed', topic, error);
      });
  });
  bag.topicUnsubs.set(topic, unsub);
}

function remake(
  bag: PushSubscriptions,
  desired: Map<Topic, Set<string>>
): void {
  if (bag.disposed) return;
  clearTopicState(bag);
  bag.unbindStatus?.();
  bag.unbindStatus = null;
  try {
    bag.pubsub.close();
  } catch (error) {
    warnPush('[push] pubsub close failed', error);
  }
  bag.pubsub = bag.options.remakePubSub();
  bag.options.onPubSubChanged?.(bag.pubsub);
  bag.lastTopicKey = topicKey(desired);
  bindStatus(bag, bag.pubsub);
  for (const [topic, scopes] of desired) {
    bag.topicToScopes.set(topic, scopes);
    subscribeTopic(bag, topic);
  }
  void clearRemovedPushApplied(bag.options.db, new Set(desired.keys()), {
    now: bag.options.now,
  }).catch((error) => {
    if (bag.disposed) return;
    warnPush('[push] clearRemovedPushApplied failed', error);
  });
}

function scopesWithTopics(bag: PushSubscriptions): Set<string> {
  const scopes = new Set<string>();
  for (const topicScopes of bag.topicToScopes.values()) {
    for (const scope of topicScopes) scopes.add(scope);
  }
  return scopes;
}

/**
 * Wakes the subscriptions a newly subscribed topic can change. A topic that
 * only a newly started subscription asks for changes just the subscriptions
 * on it. A topic newly granted to a subscription that was already live means
 * a held row (such as a membership) widened what the person may see, which
 * can change what any of their queries return, so every subscription is
 * fetched again.
 */
function wakeForAddedTopics(
  bag: PushSubscriptions,
  addedScopes: ReadonlySet<string>,
  liveBefore: ReadonlySet<string>
): void {
  if (addedScopes.size === 0) return;
  if ([...addedScopes].some((scope) => liveBefore.has(scope))) {
    bag.options.runtime.wakeAll();
    return;
  }
  bag.options.runtime.wakeScopes([...addedScopes]);
}

function syncTopicsIncremental(
  bag: PushSubscriptions,
  desired: Map<Topic, Set<string>>
): void {
  const addedScopes = new Set<string>();
  const liveBefore = scopesWithTopics(bag);

  for (const topic of [...bag.topicUnsubs.keys()]) {
    if (desired.has(topic)) continue;
    bag.topicUnsubs.get(topic)?.();
    bag.topicUnsubs.delete(topic);
    bag.topicToScopes.delete(topic);
  }

  for (const [topic, scopes] of desired) {
    bag.topicToScopes.set(topic, scopes);
    if (bag.topicUnsubs.has(topic)) continue;
    subscribeTopic(bag, topic);
    for (const scope of scopes) addedScopes.add(scope);
  }

  bag.lastTopicKey = topicKey(desired);
  void clearRemovedPushApplied(bag.options.db, new Set(desired.keys()), {
    now: bag.options.now,
  }).catch((error) => {
    if (bag.disposed) return;
    warnPush('[push] clearRemovedPushApplied failed', error);
  });

  wakeForAddedTopics(bag, addedScopes, liveBefore);
}

function syncTopics(bag: PushSubscriptions): void {
  if (bag.disposed) return;
  const desired = collectDesiredTopics(bag);
  const nextKey = topicKey(desired);
  if (nextKey === bag.lastTopicKey && bag.topicUnsubs.size === desired.size) {
    for (const [topic, scopes] of desired) {
      bag.topicToScopes.set(topic, scopes);
    }
    return;
  }
  syncTopicsIncremental(bag, desired);
}

function onStatus(bag: PushSubscriptions, next: PubSubStatus): void {
  if (bag.disposed) return;
  const prev = bag.lastStatus;
  bag.lastStatus = next;
  if (next !== prev && (next === 'connected' || next === 'down')) {
    bag.options.runtime.wakeAll();
  }
}

function bindStatus(bag: PushSubscriptions, instance: PubSub): void {
  bag.lastStatus = instance.status();
  bag.unbindStatus = instance.onStatus((next) => onStatus(bag, next));
}

function disposePushSubscriptions(bag: PushSubscriptions): void {
  if (bag.disposed) return;
  bag.disposed = true;
  clearTopicState(bag);
  bag.unbindStatus?.();
  bag.unbindStatus = null;
  for (const d of bag.disposers) d();
  bag.disposers.length = 0;
}

function tablesOverlapSubscribe(
  tables: ReadonlySet<string>,
  subscribe: ReadonlySet<string>
): boolean {
  for (const table of tables) {
    if (subscribe.has(table)) return true;
  }
  return false;
}

export function attachPush(options: AttachPushOptions): () => void {
  const bag = createPushSubscriptions(options);
  options.runtime.setAfterSweep((scopes) => {
    void commitPendingPushSeqs(bag, scopes).catch((error) => {
      if (bag.disposed) return;
      warnPush('[push] commitPendingPushSeqs failed', error);
    });
  });
  options.onBindTopicRefresh?.(() => {
    if (!bag.disposed) scheduleTopicSync(bag);
  });
  if (options.onTablesChanged !== undefined) {
    bag.disposers.push(
      options.onTablesChanged((tables) => {
        if (bag.disposed) return;
        if (tablesOverlapSubscribe(tables, bag.subscribeTables)) {
          scheduleTopicSync(bag);
        }
        if (tables.has('sync_engine_mutations')) {
          void flushTopicSync(bag).catch((error) => {
            if (bag.disposed) return;
            warnPush('[push] flushTopicSync failed', error);
          });
        }
      })
    );
  }
  remake(bag, collectDesiredTopics(bag));
  scheduleTopicSync(bag);
  bag.disposers.push(
    options.runtime.onSubscriptionsChange(() => {
      scheduleTopicSync(bag);
    })
  );
  return () => disposePushSubscriptions(bag);
}
