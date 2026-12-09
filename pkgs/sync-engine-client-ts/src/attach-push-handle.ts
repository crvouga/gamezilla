import { present } from '@pkgs/assert-root-shared-ts/present';
import { beginSyncMeasurement } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { warnPush } from '@pkgs/sync-engine-shared-ts/is-pubsub-closed-error';
import type { PushAppliedClock } from '@pkgs/sync-engine-shared-ts/push-applied';
import {
  compareCheckpoint,
  isContiguousNext,
  raiseScopeCheckpoints,
  readLastPushSeq,
  recordPushApplied,
} from '@pkgs/sync-engine-shared-ts/push-applied';
import { fanoutRowsWithinCap } from '@pkgs/sync-engine-shared-ts/select-fanout-rows';
import type { PushMessage } from '@pkgs/sync-engine-shared-ts/v2';
import type { RowImageCheckpointRaise } from './merge';
import { applyRowImages } from './merge';
import type { PushSubscriptions } from './push-subscriptions';
import {
  filterScopesByTables,
  parsePush,
  resultScopesAmong,
} from './push-subscriptions';

async function fenceScopesAtPush(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage
): Promise<void> {
  if (payload.checkpoint === undefined) return;
  const scopes = bag.topicToScopes.get(topic);
  if (scopes === undefined || scopes.size === 0) return;
  try {
    await raiseScopeCheckpoints(
      bag.options.db,
      [...scopes],
      payload.checkpoint,
      { now: bag.options.now }
    );
  } catch (error) {
    warnPush('[push] scope checkpoint fence failed', topic, error);
  }
}

function raiseFor(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage
): { readonly raise: RowImageCheckpointRaise } | Record<string, never> {
  const scopes = bag.topicToScopes.get(topic);
  if (payload.checkpoint === undefined || scopes === undefined) return {};
  return { raise: { checkpoint: payload.checkpoint, scopes: [...scopes] } };
}

async function tryApplyFanoutRows(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage
): Promise<boolean> {
  if (bag.options.rowImageFanout !== true) return false;
  const rows = payload.rows;
  if (rows === undefined || !fanoutRowsWithinCap(rows)) return false;
  const getMergeDeps = bag.options.getMergeDeps;
  if (getMergeDeps === undefined) return false;

  const clock: PushAppliedClock = { now: bag.options.now };
  const last = await readLastPushSeq(bag.options.db, topic, clock);
  if (!isContiguousNext(last, payload.pushSeq)) return false;

  try {
    await applyRowImages(getMergeDeps(), rows, raiseFor(bag, topic, payload));
    await recordPushApplied(bag.options.db, topic, payload.pushSeq, clock);
    return true;
  } catch (error) {
    warnPush('[push] row fanout apply failed; falling back', topic, error);
    return false;
  }
}

function isAlreadyApplied(
  lastPushSeq: string | null,
  pushSeq: string
): boolean {
  return lastPushSeq !== null && compareCheckpoint(pushSeq, lastPushSeq) <= 0;
}

function wakeRefetch(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage,
  scopes: Set<string>
): void {
  bag.pendingTopicPushSeqs.set(topic, payload.pushSeq);
  if (scopes.size === 1) {
    bag.options.runtime.wakeScope(
      present([...scopes][0], 'the single scope of a push')
    );
    return;
  }
  bag.options.runtime.wakeScopes([...scopes]);
}

function wakeOptimisticScopes(
  bag: PushSubscriptions,
  topicScopes: Set<string>,
  payload: PushMessage
): void {
  const scopes = filterScopesByTables(bag, topicScopes, payload.tables);
  for (const result of resultScopesAmong(bag, scopes)) scopes.delete(result);
  if (scopes.size > 0) bag.options.runtime.wakeScopes([...scopes]);
}

function wakeResultProjections(
  bag: PushSubscriptions,
  scopes: Set<string>
): void {
  const projections = resultScopesAmong(bag, scopes);
  if (projections.size > 0) bag.options.runtime.wakeScopes([...projections]);
}

async function readLastPushSeqOrWarn(
  bag: PushSubscriptions,
  topic: Topic
): Promise<{ readonly lastPushSeq: string | null } | null> {
  const clock: PushAppliedClock = { now: bag.options.now };
  try {
    return { lastPushSeq: await readLastPushSeq(bag.options.db, topic, clock) };
  } catch (error) {
    warnPush('[push] pushSeq check failed', topic, error);
    return null;
  }
}

async function applyOrQueueRefetch(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage,
  scopes: Set<string>
): Promise<void> {
  const shown = beginSyncMeasurement('peer');
  if (await tryApplyFanoutRows(bag, topic, payload)) {
    shown(true);
    wakeResultProjections(bag, scopes);
    return;
  }
  bag.pendingPeerShows.set(topic, [
    ...(bag.pendingPeerShows.get(topic) ?? []),
    shown,
  ]);
  wakeRefetch(bag, topic, payload, scopes);
}

export async function handlePush(
  bag: PushSubscriptions,
  topic: Topic,
  data: unknown
): Promise<void> {
  if (bag.disposed) return;
  const payload = parsePush(data);
  if (payload === null) return;
  const topicScopes = bag.topicToScopes.get(topic);
  if (topicScopes === undefined) return;
  if (payload.optimistic === true) {
    wakeOptimisticScopes(bag, topicScopes, payload);
    return;
  }

  const read = await readLastPushSeqOrWarn(bag, topic);
  if (read === null) return;
  if (isAlreadyApplied(read.lastPushSeq, payload.pushSeq)) {
    await fenceScopesAtPush(bag, topic, payload);
    return;
  }

  const scopes = filterScopesByTables(bag, topicScopes, payload.tables);
  if (scopes.size === 0) {
    if (
      !bag.pendingTopicPushSeqs.has(topic) &&
      isContiguousNext(read.lastPushSeq, payload.pushSeq)
    ) {
      await recordPendingPushSeq(bag, topic, payload.pushSeq);
    }
    return;
  }
  await applyOrQueueRefetch(bag, topic, payload, scopes);
}

function settlePeerShows(
  bag: PushSubscriptions,
  topic: Topic,
  applied: boolean
): void {
  for (const shown of bag.pendingPeerShows.get(topic) ?? []) shown(applied);
  bag.pendingPeerShows.delete(topic);
}

function overlapsSwept(
  topicScopes: Set<string>,
  swept: ReadonlySet<string>
): boolean {
  return [...topicScopes].some((scope) => swept.has(scope));
}

async function recordPendingPushSeq(
  bag: PushSubscriptions,
  topic: Topic,
  pushSeq: string
): Promise<void> {
  try {
    await recordPushApplied(bag.options.db, topic, pushSeq, {
      now: bag.options.now,
    });
  } catch (error) {
    warnPush('[push] recordPushApplied failed', topic, error);
  }
}

export async function commitPendingPushSeqs(
  bag: PushSubscriptions,
  sweptScopes: readonly string[]
): Promise<void> {
  if (bag.pendingTopicPushSeqs.size === 0) return;
  const swept = new Set(sweptScopes);
  for (const [topic, pushSeq] of [...bag.pendingTopicPushSeqs]) {
    const topicScopes = bag.topicToScopes.get(topic);
    if (topicScopes === undefined) {
      settlePeerShows(bag, topic, false);
      bag.pendingTopicPushSeqs.delete(topic);
      continue;
    }
    if (!overlapsSwept(topicScopes, swept)) continue;
    settlePeerShows(bag, topic, true);
    await recordPendingPushSeq(bag, topic, pushSeq);
    bag.pendingTopicPushSeqs.delete(topic);
  }
}
