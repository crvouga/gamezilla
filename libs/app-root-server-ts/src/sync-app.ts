import { resolveSessionReplayAuth } from '@libs/app-root-shared-ts/query-auth';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { PubSubNotSupportedError } from '@pkgs/pubsub-root-shared-ts/pubsub-not-supported-error';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { CreateSyncAppDeps } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { createSyncApp as createSyncEngineApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import { createExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import { createObjectStoreBlobStore } from '@pkgs/sync-engine-server-ts/object-store-blob-store';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  drainCommittedMutationOutbox,
  scopeMutationOutbox,
} from './mutation-outbox';
import type { OperationHost } from './operation-host';
import { createOperationHost } from './operation-host';
import { drainAndNotifyOutbox, requestOutboxRegistry } from './outbox-drain';
import { countTruncatedQuery } from './query-truncation';
import type { ServerHosts } from './server-hosts';

function openRequestSqlClient(): SqlClient {
  const requestStore = apiRequestAsyncLocalStorage.getStore();
  assert.defined(requestStore, 'sync sql: request store missing');
  return requestStore.sqlClient;
}

function requestBlobStore() {
  const store = apiRequestAsyncLocalStorage.getStore();
  assert.defined(store, 'blobs: request store missing');
  return createObjectStoreBlobStore(store.objectStore);
}

function resolveScopedPubSub(explicit?: PubSub): PubSub | undefined {
  return (
    explicit ?? apiRequestAsyncLocalStorage.getStore()?.pubsub ?? serverPubSub()
  );
}

function createServerScopedPubSub(explicit?: PubSub): PubSub {
  return {
    async publish(topic, data) {
      const pubsub = resolveScopedPubSub(explicit);
      if (pubsub === undefined) return;
      await pubsub.publish(topic, data);
    },
    async publishBatch(messages) {
      const pubsub = resolveScopedPubSub(explicit);
      if (pubsub === undefined) return;
      if (pubsub.publishBatch !== undefined) {
        await pubsub.publishBatch(messages);
        return;
      }
      await Promise.all(
        messages.map((message) => pubsub.publish(message.topic, message.data))
      );
    },
    subscribe() {
      throw new PubSubNotSupportedError('API pubsub is publish-only');
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
}

async function runAcceptedOperations(
  operations: OperationHost,
  consumerRegistry: OutboxConsumerRegistry,
  nextCheckpoint: () => string,
  deps: Pick<SyncAppDeps, 'app' | 'pubsub'>
): Promise<void> {
  const store = apiRequestAsyncLocalStorage.getStore();
  assert.defined(store, 'operations: request store missing');
  await operations.runWithinBudget(store.sqlClient, store.objectStore);
  await drainAndNotifyOutbox({
    db: store.sqlClient,
    clock: store.clock,
    createId: store.createId,
    objectStore: store.objectStore,
    consumerRegistry,
    topicMap: deps.app.topicMap,
    ...(deps.pubsub === undefined ? {} : { pubsub: deps.pubsub }),
    nextCheckpoint,
  });
}

type SyncAppDeps = {
  readonly app: ComposedSubs;
  readonly outboxConsumers: OutboxConsumerRegistry;
  readonly authorizeServerMutation?: MutationAuthorize;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly executors?: MutationExecutorRegistry;
  readonly timers: Timers;
  readonly hosts: ServerHosts;
  readonly pubsub?: PubSub | undefined;
  readonly rooms?: RoomServicePort;
  readonly now: () => number;
  readonly createId: () => string;
  readonly moderation: ModerationRules;
  readonly strictQueryLimits?: boolean;
};

function createCheckpointSource(now: () => number): () => string {
  let checkpointSeq = 0;
  return () => {
    checkpointSeq += 1;
    return `${String(now())}${String(checkpointSeq).padStart(6, '0')}`;
  };
}

function composeAuthorize(deps: SyncAppDeps): MutationAuthorize {
  return async (ctx) => {
    await authorizeAppMutation(ctx);
    await deps.app.authorizeMutation(ctx);
    await deps.authorizeServerMutation?.(ctx);
  };
}

function committedMutationsDrain(
  deps: SyncAppDeps,
  nextCheckpoint: () => string
): NonNullable<CreateSyncAppDeps['onCommittedMutations']> {
  return async (batch) => {
    const store = apiRequestAsyncLocalStorage.getStore();
    assert.defined(store, 'sync outbox: request store missing');
    await drainCommittedMutationOutbox({
      batch,
      consumerRegistry: requestOutboxRegistry(deps.outboxConsumers),
      topicMap: deps.app.topicMap,
      ...(deps.pubsub === undefined ? {} : { pubsub: deps.pubsub }),
      nextCheckpoint,
      objectStore: store.objectStore,
      clock: store.clock,
      createId: store.createId,
    });
  };
}

type SyncEngineRequestSettings = Omit<
  CreateSyncAppDeps,
  'executors' | 'composed' | 'onOperationsAccepted' | 'onCommittedMutations'
>;

function syncEngineRequestSettings(
  deps: SyncAppDeps,
  mutations: SyncEngineRequestSettings['mutations'],
  authorize: MutationAuthorize,
  nextCheckpoint: () => string
): SyncEngineRequestSettings {
  return {
    blobs: requestBlobStore,
    resolveAuth: resolveSessionReplayAuth,
    getSql: openRequestSqlClient,
    queries: deps.app.queries,
    ...(deps.queryRunners === undefined
      ? {}
      : { queryRunners: deps.queryRunners }),
    mutations,
    wrapMutationTx: scopeMutationOutbox,
    authorizeMutation: authorize,
    now: deps.now,
    createId: deps.createId,
    turnGames: deps.app.turnGames,
    ...(deps.rooms === undefined ? {} : { rooms: deps.rooms }),
    contentRulesAt: (atMs) => deps.moderation.at(atMs),
    pubsub: createServerScopedPubSub(deps.pubsub),
    rowImageFanout: true,
    topicMap: deps.app.topicMap,
    nextCheckpoint,
    ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
    onQueryTruncated: countTruncatedQuery(
      createLogger({ name: 'sync:query', now: deps.now })
    ),
  };
}

export async function createSyncApp(deps: SyncAppDeps) {
  const nextCheckpoint = createCheckpointSource(deps.now);
  const mutations = await deps.app.mutations();
  const authorize = composeAuthorize(deps);
  const executors = deps.executors ?? {};
  const operations = createOperationHost({
    mutations,
    executors,
    now: deps.now,
    createId: deps.createId,
    timers: deps.timers,
    authorize,
    pubsub: () => resolveScopedPubSub(deps.pubsub) ?? null,
  });
  deps.hosts.operations.install(operations);
  const external = createExternalReads({ now: deps.now, timers: deps.timers });
  deps.hosts.externalReads.install(external);
  return createSyncEngineApp({
    ...syncEngineRequestSettings(deps, mutations, authorize, nextCheckpoint),
    executors,
    composed: { external, timers: deps.timers },
    onOperationsAccepted: () =>
      runAcceptedOperations(
        operations,
        requestOutboxRegistry(deps.outboxConsumers),
        nextCheckpoint,
        deps
      ),
    onCommittedMutations: committedMutationsDrain(deps, nextCheckpoint),
  });
}
