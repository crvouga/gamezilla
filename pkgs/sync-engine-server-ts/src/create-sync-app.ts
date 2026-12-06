import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { assertExecutorsMatchContracts } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { assertRunnersMatchContracts } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import { FRAMEWORK_MUTATIONS } from '@pkgs/sync-engine-shared-ts/acknowledge-write-rejection';
import { createMonotonicCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import { withFrameworkTopicMap } from '@pkgs/sync-engine-shared-ts/framework-topic-map';
import type {
  ContentRules,
  MutationAuthorize,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { AuthErrorBody } from '@pkgs/sync-engine-shared-ts/v2';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { WriteCaptureSnapshot } from '@pkgs/sync-engine-shared-ts/write-capture';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { Hono } from 'hono';
import type { MutationLifecycle } from './mutation-lifecycle';
import { withFrameworkRunners } from './operation-query-runner';
import type { SyncSqlVariables } from './resolve-request-sql';
import {
  createSharedQueryCache,
  type QueryTruncation,
  type SharedQueryCache,
} from './run-query';
import type { ComposedQueryEnv } from './run-result-query';
import type { SyncAppAuth } from './sync-app-auth';
import { mountBlobRoutes } from './sync-app-blob-routes';
import type { MountMutationsRouteDeps } from './sync-app-mutations-route';
import { mountMutationsRoute } from './sync-app-mutations-route';
import type { MountQueryRoutesDeps } from './sync-app-query-routes';
import { mountQueryRoutes } from './sync-app-query-routes';

export type CreateSyncAppDeps = MutationLifecycle & {
  readonly resolveAuth: (
    request: Request
  ) => Promise<SyncAppAuth | AuthErrorBody>;
  readonly getSql: () => SqlClient;
  readonly queries: QueryRegistry;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly mutations: MutationRegistry;
  readonly executors?: MutationExecutorRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly onOperationsAccepted?: () => Promise<void> | void;
  readonly blobs?: () => BlobStore;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly pubsub?: PubSub;
  readonly nextCheckpoint?: () => string;
  readonly rowImageFanout?: boolean;
  readonly topicMap?: TopicMap;
  readonly strictQueryLimits?: boolean;
  readonly onQueryTruncated?: (clip: QueryTruncation) => void;
  readonly authorizeMutation?: MutationAuthorize;
  readonly turnGames?: TurnGames;
  readonly rooms?: RoomServicePort;
  readonly contentRulesAt?: (atMs: number) => ContentRules;
  readonly onCommitted?: (
    captures: readonly WriteCaptureSnapshot[]
  ) => Promise<void>;
};

const FRAMEWORK_MUTATION_NAMES: ReadonlySet<string> = new Set(
  FRAMEWORK_MUTATIONS.map((m) => m.name)
);

function productOnly(authorize: MutationAuthorize): MutationAuthorize {
  return async (ctx) => {
    if (FRAMEWORK_MUTATION_NAMES.has(ctx.name)) return;
    await authorize(ctx);
  };
}

type SyncRegistries = {
  readonly mutations: MutationRegistry;
  readonly queries: QueryRegistry;
  readonly queryRunners: ResultRunnerRegistry;
  readonly nextCheckpoint: () => string;
};

function queryRoutesDeps(
  deps: CreateSyncAppDeps,
  registries: SyncRegistries,
  sharedQueryCache?: SharedQueryCache
): MountQueryRoutesDeps {
  return {
    resolveAuth: deps.resolveAuth,
    getSql: deps.getSql,
    queries: registries.queries,
    runners: registries.queryRunners,
    ...(deps.composed === undefined ? {} : { composed: deps.composed }),
    nextCheckpoint: registries.nextCheckpoint,
    now: deps.now,
    ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
    ...(deps.onQueryTruncated === undefined
      ? {}
      : { onQueryTruncated: deps.onQueryTruncated }),
    ...(sharedQueryCache === undefined ? {} : { sharedQueryCache }),
  };
}

function mutationsTransportDeps(
  deps: CreateSyncAppDeps,
  topicMap: ReturnType<typeof withFrameworkTopicMap>
) {
  return {
    ...(deps.executors === undefined ? {} : { executors: deps.executors }),
    ...(deps.onOperationsAccepted === undefined
      ? {}
      : { onOperationsAccepted: deps.onOperationsAccepted }),
    ...(deps.pubsub !== undefined ? { pubsub: deps.pubsub } : {}),
    ...(deps.rowImageFanout === true ? { rowImageFanout: true } : {}),
    ...(topicMap !== undefined ? { topicMap } : {}),
    ...(deps.authorizeMutation !== undefined
      ? { authorize: productOnly(deps.authorizeMutation) }
      : {}),
  };
}

function mutationsDomainDeps(deps: CreateSyncAppDeps) {
  return {
    ...(deps.turnGames === undefined ? {} : { turnGames: deps.turnGames }),
    ...(deps.rooms === undefined ? {} : { rooms: deps.rooms }),
    ...(deps.contentRulesAt !== undefined
      ? { contentRulesAt: deps.contentRulesAt }
      : {}),
    ...(deps.wrapMutationTx === undefined
      ? {}
      : { wrapMutationTx: deps.wrapMutationTx }),
    ...(deps.onCommittedMutations === undefined
      ? {}
      : { onCommittedMutations: deps.onCommittedMutations }),
    ...(deps.onCommitted === undefined
      ? {}
      : { onCommitted: deps.onCommitted }),
  };
}

function mutationsRouteDeps(
  deps: CreateSyncAppDeps,
  registries: SyncRegistries
): MountMutationsRouteDeps {
  const topicMap = withFrameworkTopicMap(deps.topicMap);
  return {
    resolveAuth: deps.resolveAuth,
    getSql: deps.getSql,
    mutations: registries.mutations,
    now: deps.now,
    createId: deps.createId,
    nextCheckpoint: registries.nextCheckpoint,
    ...mutationsTransportDeps(deps, topicMap),
    ...mutationsDomainDeps(deps),
  };
}

export function createSyncApp(deps: CreateSyncAppDeps) {
  const registries: SyncRegistries = {
    nextCheckpoint:
      deps.nextCheckpoint ?? createMonotonicCheckpoint(deps.now).next,
    mutations: withFrameworkMutations(deps.mutations),
    queries: withFrameworkQueries(deps.queries),
    queryRunners: withFrameworkRunners(deps.queryRunners ?? {}),
  };
  assertExecutorsMatchContracts(registries.mutations, deps.executors ?? {});
  assertRunnersMatchContracts(registries.queries, registries.queryRunners);
  const app = new Hono<{ Variables: SyncSqlVariables }>();
  const sharedQueryCache =
    deps.pubsub === undefined ? undefined : createSharedQueryCache();
  mountQueryRoutes(app, queryRoutesDeps(deps, registries, sharedQueryCache));
  if (deps.blobs !== undefined)
    mountBlobRoutes(app, {
      resolveAuth: deps.resolveAuth,
      getSql: deps.getSql,
      getStore: deps.blobs,
      now: deps.now,
      createId: deps.createId,
    });
  mountMutationsRoute(app, mutationsRouteDeps(deps, registries));
  return app;
}
