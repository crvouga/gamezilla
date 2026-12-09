import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { accountMutationEnv } from '@libs/auth-shared-ts/account-mutation-env';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import { SpanStatusCode } from '@opentelemetry/api';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import {
  createServiceRecorder,
  type ServiceRecorder,
} from '@pkgs/observability-root-shared-ts/experience-metrics';
import { beginSyncMeasurement } from '@pkgs/observability-root-shared-ts/metric-contract';
import { observeSync, withSpan } from '@pkgs/observability-root-shared-ts/span';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import {
  type DrainOutboxDeps,
  drainOutbox,
  type ObserveDelivery,
} from '@pkgs/outbox-shared-ts/drain';
import { hasDueOutboxWork } from '@pkgs/outbox-shared-ts/due-work';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import {
  type TopicMap,
  topicMapCtxFromEnv,
} from '@pkgs/sync-engine-shared-ts/topic-map';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import {
  capturedOutboxScope,
  consumersForEvents,
  extendEventTypes,
} from './outbox-event-scope';
import {
  countExhaustedOutboxDeliveries,
  observeOutboxReadyAge,
} from './outbox-health';
import { outboxNotificationPlan } from './outbox-notification-plan';
import {
  type OutboxServiceTargets,
  outboxServiceTargets,
} from './outbox-service-targets';

const observeOutboxDelivery: ObserveDelivery = (info, run) =>
  withSpan(
    'outbox.deliver',
    async (span) => {
      const result = await run();
      if (!result.ok) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: result.failure ?? 'delivery failed',
        });
      }
      return result;
    },
    {
      [ATTR.APP_OUTBOX_CONSUMER]: info.consumerId,
      [ATTR.APP_OUTBOX_EVENT_TYPE]: info.eventType,
      [ATTR.APP_OUTBOX_EVENT_ID]: info.eventId,
      [ATTR.APP_OUTBOX_ATTEMPT]: info.attempt,
      [ATTR.CODE_FILE_PATH]: 'libs/app-root-server-ts/src/outbox-drain.ts',
      [ATTR.CODE_FUNCTION_NAME]: 'observeOutboxDelivery',
    }
  );

type ActiveRegistry = {
  readonly set: (next: OutboxConsumerRegistry) => void;
  readonly get: () => OutboxConsumerRegistry | null;
};

function createActiveRegistry(): ActiveRegistry {
  let current: OutboxConsumerRegistry | null = null;
  return {
    set: (next) => {
      current = next;
    },
    get: () => current,
  };
}

const activeRegistry = createActiveRegistry();
const topicMaps = new WeakMap<OutboxConsumerRegistry, TopicMap>();

export function requestOutboxRegistry(
  all: OutboxConsumerRegistry
): OutboxConsumerRegistry {
  const requests = new OutboxConsumerRegistry();
  requests.registerAll(
    all
      .all()
      .filter(
        (consumer) =>
          consumer.delivery !== 'background' &&
          !consumer.id.startsWith('telemetry:')
      )
  );
  const topicMap = topicMaps.get(all);
  if (topicMap !== undefined) topicMaps.set(requests, topicMap);
  return requests;
}

export function setOutboxConsumerRegistry(
  next: OutboxConsumerRegistry,
  topicMap: TopicMap
): void {
  activeRegistry.set(next);
  topicMaps.set(next, topicMap);
}

export function getOutboxConsumerRegistry(): OutboxConsumerRegistry {
  const registry = activeRegistry.get();
  assert.defined(
    registry,
    'outbox registry: not composed — createServer sets it from the sub fold'
  );
  return registry;
}

type DrainAndNotifyArgs = {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly pubsub?: PubSub | null;
  readonly objectStore: ObjectStore;
  readonly consumerRegistry?: OutboxConsumerRegistry;
  readonly eventIds?: readonly string[];
  readonly causationIds?: readonly string[];
  readonly eventTypes?: readonly string[];
  readonly reconcileSinceMs?: number;
  readonly topicMap?: TopicMap;
  readonly nextCheckpoint?: () => string;
  readonly maxPasses?: number;
  readonly limit?: number;
  readonly service?: ServiceRecorder;
};

type WrappedCapture = ReturnType<typeof wrapMutationDb>;
type MeasureDelivery = NonNullable<DrainOutboxDeps['measureDelivery']>;
type AfterDelivery = NonNullable<DrainOutboxDeps['afterDelivery']>;
type WrapConsumerTx = NonNullable<DrainOutboxDeps['wrapConsumerTx']>;

type PendingDelivery = {
  readonly capture: WrappedCapture | undefined;
  readonly dueAtMs: number | null;
};

type PassTracker = {
  readonly attempted: WrappedCapture[];
  readonly committed: WrappedCapture[];
  pending: PendingDelivery | undefined;
  notified: number;
};

type PassState = {
  eventIds: Set<string> | undefined;
  eventTypes: Set<string> | undefined;
};

type PassContext = {
  readonly args: DrainAndNotifyArgs;
  readonly consumers: OutboxConsumerRegistry;
  readonly targets: OutboxServiceTargets;
  readonly state: PassState;
};

type PassOutcome = {
  readonly processed: number;
  readonly more: boolean;
};

export async function drainAndNotifyOutbox(
  args: DrainAndNotifyArgs
): Promise<number> {
  if (args.causationIds?.length === 0) return 0;
  const consumers = args.consumerRegistry ?? getOutboxConsumerRegistry();
  const passArgs = withComposedTopicMap(args, consumers);
  const targets = drainServiceTargets(args);
  const eventIds =
    args.eventIds === undefined ? undefined : new Set(args.eventIds);
  if (eventIds?.size === 0) return 0;
  const state: PassState = {
    eventIds,
    eventTypes:
      args.eventTypes === undefined ? undefined : new Set(args.eventTypes),
  };
  return drainPasses(
    { args: passArgs, consumers, targets, state },
    args.maxPasses ?? 8
  );
}

async function drainPasses(
  context: PassContext,
  maxPasses: number
): Promise<number> {
  let processed = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    const outcome = await drainPass(context, pass + 1 >= maxPasses);
    processed += outcome.processed;
    if (!outcome.more) break;
  }
  return processed;
}

async function drainPass(
  context: PassContext,
  isLastPass: boolean
): Promise<PassOutcome> {
  const { args, consumers, targets, state } = context;
  const capture = capturedPass(
    args,
    state.eventTypes === undefined
      ? consumers
      : consumersForEvents(consumers, state.eventTypes),
    state.eventIds === undefined ? undefined : [...state.eventIds],
    targets
  );
  const result = await drainOutbox(capture.deps);
  const captured = capturedOutboxScope(
    capture.committed.map((part) => part.getCapture()),
    args.clock.now()
  );
  for (const id of captured.eventIds) state.eventIds?.add(id);
  state.eventTypes = extendEventTypes(state.eventTypes, captured.eventTypes);
  if (result.processed === 0 || isLastPass)
    return { processed: result.processed, more: false };
  const eventWrites = capture.attempted.some((part) =>
    part.getCapture().tables.includes('outbox_events')
  );
  const more = eventWrites || (await hasDueOutboxWork(capture.deps));
  return { processed: result.processed, more };
}

function drainServiceTargets(args: DrainAndNotifyArgs): OutboxServiceTargets {
  return outboxServiceTargets(
    args.service ?? createServiceRecorder(),
    args.clock
  );
}

function withComposedTopicMap(
  args: DrainAndNotifyArgs,
  consumers: OutboxConsumerRegistry
): DrainAndNotifyArgs {
  const topicMap = args.topicMap ?? topicMaps.get(consumers);
  return topicMap === undefined ? args : { ...args, topicMap };
}

function measureDeliveryFor(
  clock: Clock,
  registry: OutboxConsumerRegistry
): MeasureDelivery {
  return (info) =>
    registry.get(info.consumerId)?.delivery === 'background'
      ? () => undefined
      : beginSyncMeasurement('delivery', clock.now() - info.eligibleAtMs);
}

function observeDeliveryFor(tracker: PassTracker): ObserveDelivery {
  return (info, run) => {
    const capture = tracker.attempted.at(-1);
    return observeOutboxDelivery(info, async () => {
      const result = await run();
      if (result.ok) tracker.pending = { capture, dueAtMs: info.dueAtMs };
      return result;
    });
  };
}

function afterDeliveryFor(
  args: DrainAndNotifyArgs,
  registry: OutboxConsumerRegistry,
  targets: OutboxServiceTargets,
  tracker: PassTracker
): AfterDelivery {
  return async (result) => {
    const pending = tracker.pending;
    if (result.processed > 0 && pending?.capture !== undefined) {
      tracker.committed.push(pending.capture);
      targets.noticesDelivered(pending.dueAtMs, pending.capture.getCapture());
    }
    tracker.pending = undefined;
    countExhaustedOutboxDeliveries(result.exhausted);
    targets.finished(result);
    await notifyCommittedPass(
      args,
      registry,
      tracker.committed.slice(tracker.notified),
      result.notifyUserIds
    );
    tracker.notified = tracker.committed.length;
  };
}

function wrapConsumerTxFor(
  args: DrainAndNotifyArgs,
  tracker: PassTracker
): WrapConsumerTx {
  return (tx, consumer) => {
    const wrapped = wrapMutationDb(tx, accountMutationEnv('', args), {
      hardDeletable: new Set(consumer.erases ?? []),
    });
    tracker.attempted.push(wrapped);
    return wrapped.tx;
  };
}

function optionalDrainBounds(
  args: DrainAndNotifyArgs,
  eventIds: readonly string[] | undefined
): Pick<
  DrainOutboxDeps,
  'limit' | 'eventIds' | 'causationIds' | 'reconcileSinceMs'
> {
  return {
    ...(args.limit === undefined ? {} : { limit: args.limit }),
    ...(eventIds === undefined ? {} : { eventIds }),
    ...(args.causationIds === undefined
      ? {}
      : { causationIds: args.causationIds }),
    ...(args.reconcileSinceMs === undefined
      ? {}
      : { reconcileSinceMs: args.reconcileSinceMs }),
  };
}

function capturedPass(
  args: DrainAndNotifyArgs,
  registry: OutboxConsumerRegistry,
  eventIds: readonly string[] | undefined,
  targets: OutboxServiceTargets
) {
  const tracker: PassTracker = {
    attempted: [],
    committed: [],
    pending: undefined,
    notified: 0,
  };
  const deps: DrainOutboxDeps = {
    db: args.db,
    clock: args.clock,
    createId: args.createId,
    registry,
    objectStore: args.objectStore,
    observePhase: (stage, run) => observeSync(stage, run),
    measureDelivery: measureDeliveryFor(args.clock, registry),
    observeOldestReady: (eligibleAtMs) =>
      observeOutboxReadyAge(
        eligibleAtMs === null ? 0 : args.clock.now() - eligibleAtMs
      ),
    observeClaimed: targets.claimed,
    afterDelivery: afterDeliveryFor(args, registry, targets, tracker),
    observeDelivery: observeDeliveryFor(tracker),
    ...optionalDrainBounds(args, eventIds),
    wrapConsumerTx: wrapConsumerTxFor(args, tracker),
  };
  return { deps, attempted: tracker.attempted, committed: tracker.committed };
}

function resolveDrainPubSub(args: DrainAndNotifyArgs): PubSub | null {
  if (args.pubsub !== undefined) return args.pubsub;
  const store = apiRequestAsyncLocalStorage.getStore();
  if (store?.pubsub !== undefined) return store.pubsub;
  return store === undefined ? null : (serverPubSub() ?? null);
}

async function notifyCommittedPass(
  args: DrainAndNotifyArgs,
  consumers: OutboxConsumerRegistry,
  captures: readonly ReturnType<typeof wrapMutationDb>[],
  notifyUserIds: readonly string[]
): Promise<void> {
  const plan = await outboxNotificationPlan({
    topicMap: args.topicMap ?? topicMaps.get(consumers),
    captures: captures.map((capture) => capture.getCapture()),
    notifyUserIds,
    db: args.db,
    ctx: topicMapCtxFromEnv(
      accountMutationEnv(notifyUserIds[0] ?? 'system', args)
    ),
  });
  if (plan.topics.length === 0) return;
  const pubsub = resolveDrainPubSub(args);
  if (pubsub === null) return;
  await notifyChannels({
    pubsub,
    sql: args.db,
    topics: plan.topics,
    ...(plan.rowsByTopic === undefined || args.nextCheckpoint === undefined
      ? {}
      : { rowsByTopic: plan.rowsByTopic }),
    ...(args.nextCheckpoint === undefined
      ? {}
      : { checkpoint: args.nextCheckpoint() }),
    tables: [
      ...new Set(captures.flatMap((capture) => capture.getCapture().tables)),
    ].sort(),
    label: 'outbox-drain',
    now: args.clock.now,
  });
}
