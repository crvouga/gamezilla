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

function isDuplicatePushSeq(lastPushSeq: string, pushSeq: string): boolean {
  return compareCheckpoint(pushSeq, lastPushSeq) === 0;
}

function wakeRefetch(
  bag: PushSubscriptions,
  topic: Topic,
  payload: PushMessage,
  scopes: Set<string>
): void {
  bag.pendingTopicPushSeqs.set(topic, payload.pushSeq);
  if (scopes.size === 1) {
    bag.options.runtime.wakeScope([...scopes][0]!);
    return;
  }
  bag.options.runtime.wakeScopes([...scopes]);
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
    const scopes = filterScopesByTables(bag, topicScopes, payload.tables);
    for (const result of resultScopesAmong(bag, scopes)) scopes.delete(result);
    if (scopes.size > 0) bag.options.runtime.wakeScopes([...scopes]);
    return;
  }

  let lastPushSeq: string | null;
  const clock: PushAppliedClock = { now: bag.options.now };
  try {
    lastPushSeq = await readLastPushSeq(bag.options.db, topic, clock);
  } catch (error) {
    warnPush('[push] pushSeq check failed', topic, error);
    return;
  }

  if (
    lastPushSeq !== null &&
    (isDuplicatePushSeq(lastPushSeq, payload.pushSeq) ||
      compareCheckpoint(payload.pushSeq, lastPushSeq) <= 0)
  ) {
    await fenceScopesAtPush(bag, topic, payload);
    return;
  }

  const scopes = filterScopesByTables(bag, topicScopes, payload.tables);
  if (scopes.size === 0) return;
  const shown = beginSyncMeasurement('peer');
  if (await tryApplyFanoutRows(bag, topic, payload)) {
    shown(true);
    const projections = resultScopesAmong(bag, scopes);
    if (projections.size > 0) bag.options.runtime.wakeScopes([...projections]);
    return;
  }
  bag.pendingPeerShows.set(topic, [
    ...(bag.pendingPeerShows.get(topic) ?? []),
    shown,
  ]);
  wakeRefetch(bag, topic, payload, scopes);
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
      for (const shown of bag.pendingPeerShows.get(topic) ?? []) shown(false);
      bag.pendingPeerShows.delete(topic);
      bag.pendingTopicPushSeqs.delete(topic);
      continue;
    }
    let overlap = false;
    for (const scope of topicScopes) {
      if (swept.has(scope)) {
        overlap = true;
        break;
      }
    }
    if (!overlap) continue;
    for (const shown of bag.pendingPeerShows.get(topic) ?? []) shown(true);
    bag.pendingPeerShows.delete(topic);
    try {
      await recordPushApplied(bag.options.db, topic, pushSeq, {
        now: bag.options.now,
      });
    } catch (error) {
      warnPush('[push] recordPushApplied failed', topic, error);
    }
    bag.pendingTopicPushSeqs.delete(topic);
  }
}
