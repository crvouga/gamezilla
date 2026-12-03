import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type { BlobTransport } from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { assertExecutorsMatchContracts } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import {
  blobUploadStatus,
  completeBlob,
  storeBlobChunk,
} from '@pkgs/sync-engine-server-ts/blob-upload';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import { withFrameworkRunners } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import { pruneMutationArtifacts } from '@pkgs/sync-engine-server-ts/prune-mutation-artifacts';
import type { ComposedQueryEnv } from '@pkgs/sync-engine-server-ts/run-result-query';
import type { MonotonicCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import { createMonotonicCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import { withFrameworkTopicMap } from '@pkgs/sync-engine-shared-ts/framework-topic-map';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { EdgeFaultController } from './edge-faults';
import type { HarnessHttpServerHandlers } from './http-bridge-types';
import { openHarnessSqliteServer } from './open-harness-sqlite';
import type {
  HarnessServerAuth,
  HarnessServerHandlerCtx,
} from './server-handlers';
import { createHandleMutations, createHandleQuery } from './server-handlers';

export type HarnessServer = {
  readonly db: SqlClient;
  readonly handlers: HarnessHttpServerHandlers;
  readonly setAuth: (auth: HarnessServerAuth) => void;
  readonly blobTransport: (clientNode: string) => BlobTransport;
  readonly pruneArtifacts: (olderThanMs: number) => Promise<void>;
  readonly notifyFanout: (args: {
    readonly topics: readonly string[];
    readonly tables: readonly string[];
    readonly label: string;
  }) => Promise<void>;
  readonly checkpointHighWater: () => bigint;
  readonly dispose: () => Promise<void>;
};

export type OpenHarnessServerArgs = {
  readonly now: () => number;
  readonly createId: CreateId;
  readonly pubsub: PubSub;
  readonly resolveAuth: (clientId: string) => HarnessServerAuth;
  readonly mutationRegistry: MutationRegistry;
  readonly queryRegistry: QueryRegistry;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly localSchema: LocalDomainSchema;
  readonly rowImageFanout?: boolean;
  readonly faults?: EdgeFaultController;
  readonly topicMap?: TopicMap;
  readonly checkpoint?: MonotonicCheckpoint;
  readonly executors?: MutationExecutorRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly onOperationsAccepted?: () => void;
  readonly blobStore?: BlobStore;
  readonly existingDb?: SqlClient;
  readonly onDisposeDb?: () => Promise<void>;
  readonly checkpointFloor?: bigint;
};

function buildHandlerCtx(args: {
  readonly db: SqlClient;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly pubsub: PubSub;
  readonly resolveAuth: (clientId: string) => HarnessServerAuth;
  readonly mutations: MutationRegistry;
  readonly queries: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly getAuth: () => HarnessServerAuth;
  readonly setAuth: (auth: HarnessServerAuth) => void;
  readonly nextCheckpoint: () => string;
  readonly rowImageFanout: boolean;
  readonly faults?: EdgeFaultController;
  readonly topicMap?: TopicMap;
  readonly executors?: MutationExecutorRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly onOperationsAccepted?: () => void;
}): HarnessServerHandlerCtx {
  const topicMap = withFrameworkTopicMap(args.topicMap);
  const { faults } = args;
  return {
    db: args.db,
    now: args.now,
    createId: args.createId,
    pubsub: args.pubsub,
    resolveAuth: args.resolveAuth,
    mutations: args.mutations,
    queries: args.queries,
    ...(args.runners === undefined ? {} : { runners: args.runners }),
    ...(args.executors === undefined ? {} : { executors: args.executors }),
    ...(args.composed === undefined ? {} : { composed: args.composed }),
    ...(args.onOperationsAccepted === undefined
      ? {}
      : { onOperationsAccepted: args.onOperationsAccepted }),
    getAuth: args.getAuth,
    setAuth: args.setAuth,
    nextCheckpoint: args.nextCheckpoint,
    rowImageFanout: args.rowImageFanout,
    ...(topicMap !== undefined ? { topicMap } : {}),
    ...(faults !== undefined
      ? { shouldFailPublish: () => faults.takePublishFault() }
      : {}),
  };
}

function authForQuery(
  ctx: Pick<HarnessServerHandlerCtx, 'resolveAuth' | 'getAuth'>,
  clientNode: string | undefined
): HarnessServerAuth {
  if (clientNode === undefined || clientNode.length === 0) {
    return ctx.getAuth();
  }
  const byDevice = ctx.resolveAuth(`device:${clientNode}`);
  if (!byDevice.isAnon) return byDevice;
  const byNode = ctx.resolveAuth(clientNode);
  if (!byNode.isAnon) return byNode;
  return ctx.getAuth();
}

async function openServerDb(
  args: OpenHarnessServerArgs
): Promise<{ readonly db: SqlClient; readonly closeDb: () => Promise<void> }> {
  if (args.existingDb !== undefined)
    return {
      db: args.existingDb,
      closeDb: args.onDisposeDb ?? (() => Promise.resolve()),
    };
  const bundle = await openHarnessSqliteServer(args.localSchema);
  return { db: bundle.sqlClient, closeDb: () => bundle.close() };
}

function serverBlobTransport(
  args: OpenHarnessServerArgs,
  db: SqlClient,
  actorId: string
): BlobTransport {
  const service = () => {
    if (args.blobStore === undefined)
      throw new Error('harness: no blob store configured');
    return {
      db,
      store: args.blobStore,
      now: args.now,
      createId: args.createId,
    };
  };
  return {
    putChunk: (chunk) => storeBlobChunk(service(), actorId, chunk),
    status: (id) => blobUploadStatus(service(), actorId, id),
    complete: (id) => completeBlob(service(), actorId, id),
  };
}

export async function openHarnessServer(
  args: OpenHarnessServerArgs
): Promise<HarnessServer> {
  const { db, closeDb } = await openServerDb(args);
  const mutations = withFrameworkMutations(args.mutationRegistry);
  const queries = withFrameworkQueries(args.queryRegistry);
  const runners = withFrameworkRunners(args.queryRunners ?? {});
  assertExecutorsMatchContracts(mutations, args.executors ?? {});
  let stickyAuth: HarnessServerAuth = {
    actorId: 'server',
    deviceId: 'server',
    accountId: null,
    isAnon: true,
  };

  const checkpoints =
    args.checkpoint ??
    createMonotonicCheckpoint(
      args.now,
      args.checkpointFloor !== undefined
        ? { initialLast: args.checkpointFloor }
        : undefined
    );

  const ctx = buildHandlerCtx({
    db,
    now: args.now,
    createId: args.createId,
    pubsub: args.pubsub,
    resolveAuth: args.resolveAuth,
    mutations,
    queries,
    runners,
    ...(args.executors === undefined ? {} : { executors: args.executors }),
    ...(args.composed === undefined ? {} : { composed: args.composed }),
    ...(args.onOperationsAccepted === undefined
      ? {}
      : { onOperationsAccepted: args.onOperationsAccepted }),
    getAuth: () => stickyAuth,
    setAuth: (auth) => {
      stickyAuth = auth;
    },
    nextCheckpoint: checkpoints.next,
    rowImageFanout: args.rowImageFanout !== false,
    ...(args.topicMap !== undefined ? { topicMap: args.topicMap } : {}),
    ...(args.faults !== undefined ? { faults: args.faults } : {}),
  });

  const handleOneQuery = createHandleQuery(ctx);
  const handleMutations = createHandleMutations(ctx);

  return {
    db,
    setAuth: (auth) => {
      stickyAuth = auth;
    },
    handlers: {
      handleQuery: (reqs, clientNode) => {
        const auth = authForQuery(ctx, clientNode);
        return Promise.all(reqs.map((r) => handleOneQuery(r, auth)));
      },
      handleMutations,
    },
    blobTransport: (clientNode) =>
      serverBlobTransport(args, db, authForQuery(ctx, clientNode).actorId),
    pruneArtifacts: (olderThanMs) =>
      pruneMutationArtifacts(db, olderThanMs, new Date(args.now())),
    notifyFanout: async ({ topics, tables, label }) => {
      await notifyChannels({
        pubsub: args.pubsub,
        sql: db,
        topics: [...topics],
        tables: [...tables],
        label,
        now: args.now,
      });
    },
    checkpointHighWater: checkpoints.highWater,
    dispose: () => closeDb(),
  };
}
