import { present } from '@pkgs/assert-root-shared-ts/present';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import { pruneMutationArtifacts } from '@pkgs/sync-engine-server-ts/prune-mutation-artifacts';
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
}): HarnessServerHandlerCtx {
  const topicMap = withFrameworkTopicMap(args.topicMap);
  return {
    db: args.db,
    now: args.now,
    createId: args.createId,
    pubsub: args.pubsub,
    resolveAuth: args.resolveAuth,
    mutations: args.mutations,
    queries: args.queries,
    ...(args.runners === undefined ? {} : { runners: args.runners }),
    getAuth: args.getAuth,
    setAuth: args.setAuth,
    nextCheckpoint: args.nextCheckpoint,
    rowImageFanout: args.rowImageFanout,
    ...(topicMap !== undefined ? { topicMap } : {}),
    ...(args.faults !== undefined
      ? {
          shouldFailPublish: () =>
            present(args.faults, 'args.faults').takePublishFault(),
        }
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

type ServerDbHandle = {
  readonly db: SqlClient;
  readonly closeDb: () => Promise<void>;
};

async function openServerDb(
  args: OpenHarnessServerArgs
): Promise<ServerDbHandle> {
  if (args.existingDb !== undefined) {
    return {
      db: args.existingDb,
      closeDb: args.onDisposeDb ?? (() => Promise.resolve()),
    };
  }
  const bundle = await openHarnessSqliteServer(args.localSchema);
  return { db: bundle.sqlClient, closeDb: () => bundle.close() };
}

function serverCheckpoints(args: OpenHarnessServerArgs): MonotonicCheckpoint {
  return (
    args.checkpoint ??
    createMonotonicCheckpoint(
      args.now,
      args.checkpointFloor !== undefined
        ? { initialLast: args.checkpointFloor }
        : undefined
    )
  );
}

function serverHandlers(
  ctx: HarnessServerHandlerCtx
): HarnessHttpServerHandlers {
  const handleOneQuery = createHandleQuery(ctx);
  const handleMutations = createHandleMutations(ctx);
  return {
    handleQuery: (reqs, clientNode) => {
      const auth = authForQuery(ctx, clientNode);
      return Promise.all(reqs.map((r) => handleOneQuery(r, auth)));
    },
    handleMutations,
  };
}

export async function openHarnessServer(
  args: OpenHarnessServerArgs
): Promise<HarnessServer> {
  const { db, closeDb } = await openServerDb(args);
  const mutations = withFrameworkMutations(args.mutationRegistry);
  let stickyAuth: HarnessServerAuth = {
    actorId: 'server',
    deviceId: 'server',
    accountId: null,
    isAnon: true,
  };
  const checkpoints = serverCheckpoints(args);
  const ctx = buildHandlerCtx({
    db,
    now: args.now,
    createId: args.createId,
    pubsub: args.pubsub,
    resolveAuth: args.resolveAuth,
    mutations,
    queries: args.queryRegistry,
    ...(args.queryRunners === undefined ? {} : { runners: args.queryRunners }),
    getAuth: () => stickyAuth,
    setAuth: (auth) => {
      stickyAuth = auth;
    },
    nextCheckpoint: checkpoints.next,
    rowImageFanout: args.rowImageFanout !== false,
    ...(args.topicMap !== undefined ? { topicMap: args.topicMap } : {}),
    ...(args.faults !== undefined ? { faults: args.faults } : {}),
  });

  return {
    db,
    setAuth: (auth) => {
      stickyAuth = auth;
    },
    handlers: serverHandlers(ctx),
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
