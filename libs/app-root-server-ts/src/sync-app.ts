import { resolveSessionReplayAuth } from '@libs/app-root-shared-ts/query-auth';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { serverPubSub } from '@libs/pubsub-server-ts/server-pubsub';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { PubSubNotSupportedError } from '@pkgs/pubsub-root-shared-ts/pubsub-not-supported-error';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { createSyncApp as createSyncEngineApp } from '@pkgs/sync-engine-server-ts/create-sync-app';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  drainCommittedMutationOutbox,
  scopeMutationOutbox,
} from './mutation-outbox';
import { requestOutboxRegistry } from './outbox-drain';
import { countTruncatedQuery } from './query-truncation';

function openRequestSqlClient(): SqlClient {
  const requestStore = apiRequestAsyncLocalStorage.getStore();
  assert.defined(requestStore, 'sync sql: request store missing');
  return requestStore.sqlClient;
}

function createServerScopedPubSub(): PubSub {
  return {
    async publish(topic, data) {
      const pubsub = serverPubSub();
      if (pubsub === undefined) return;
      await pubsub.publish(topic, data);
    },
    subscribe() {
      throw new PubSubNotSupportedError('API pubsub is publish-only');
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
}

export async function createSyncApp(deps: {
  readonly app: ComposedSubs;
  readonly outboxConsumers: OutboxConsumerRegistry;
  readonly authorizeServerMutation?: MutationAuthorize;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly rooms?: RoomServicePort;
  readonly now: () => number;
  readonly createId: () => string;
  readonly moderation: ModerationRules;
  readonly strictQueryLimits?: boolean;
}) {
  let checkpointSeq = 0;
  const nextCheckpoint = (): string => {
    checkpointSeq += 1;
    return `${String(deps.now())}${String(checkpointSeq).padStart(6, '0')}`;
  };
  const mutations = await deps.app.mutations();
  return createSyncEngineApp({
    resolveAuth: resolveSessionReplayAuth,
    getSql: openRequestSqlClient,
    queries: deps.app.queries,
    ...(deps.queryRunners === undefined
      ? {}
      : { queryRunners: deps.queryRunners }),
    mutations,
    wrapMutationTx: scopeMutationOutbox,
    authorizeMutation: async (ctx) => {
      await authorizeAppMutation(ctx);
      await deps.app.authorizeMutation(ctx);
      await deps.authorizeServerMutation?.(ctx);
    },
    now: deps.now,
    createId: deps.createId,
    turnGames: deps.app.turnGames,
    ...(deps.rooms === undefined ? {} : { rooms: deps.rooms }),
    contentRulesAt: (atMs) => deps.moderation.at(atMs),
    pubsub: createServerScopedPubSub(),
    rowImageFanout: true,
    topicMap: deps.app.topicMap,
    onCommittedMutations: async (batch) => {
      const store = apiRequestAsyncLocalStorage.getStore();
      assert.defined(store, 'sync outbox: request store missing');
      await drainCommittedMutationOutbox({
        batch,
        consumerRegistry: requestOutboxRegistry(deps.outboxConsumers),
        nextCheckpoint,
        objectStore: store.objectStore,
        clock: store.clock,
        createId: store.createId,
      });
    },
    nextCheckpoint,
    ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
    onQueryTruncated: countTruncatedQuery(
      createLogger({ name: 'sync:query', now: deps.now })
    ),
  });
}
