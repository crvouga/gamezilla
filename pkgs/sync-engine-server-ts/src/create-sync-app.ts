import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { assertRunnersMatchContracts } from '@pkgs/sync-engine-results-shared-ts/result-runner';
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
import type { SyncSqlVariables } from './resolve-request-sql';
import type { QueryTruncation } from './run-query';
import type { SyncAppAuth } from './sync-app-auth';
import type { MountMutationsRouteDeps } from './sync-app-mutations-route';
import { mountMutationsRoute } from './sync-app-mutations-route';
import { mountQueryRoutes } from './sync-app-query-routes';

export type CreateSyncAppDeps = MutationLifecycle & {
  readonly resolveAuth: (
    request: Request
  ) => Promise<SyncAppAuth | AuthErrorBody>;
  readonly getSql: () => SqlClient;
  readonly queries: QueryRegistry;
  readonly queryRunners?: ResultRunnerRegistry;
  readonly mutations: MutationRegistry;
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

function queryRouteOptions(
  deps: CreateSyncAppDeps,
  nextCheckpoint: () => string
): Parameters<typeof mountQueryRoutes>[1] {
  return {
    resolveAuth: deps.resolveAuth,
    getSql: deps.getSql,
    queries: deps.queries,
    ...(deps.queryRunners === undefined ? {} : { runners: deps.queryRunners }),
    nextCheckpoint,
    now: deps.now,
    ...(deps.strictQueryLimits === true ? { strictQueryLimits: true } : {}),
    ...(deps.onQueryTruncated === undefined
      ? {}
      : { onQueryTruncated: deps.onQueryTruncated }),
  };
}

function mutationFeatureOptions(
  deps: CreateSyncAppDeps
): Partial<MountMutationsRouteDeps> {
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
  };
}

function mutationRouteOptions(
  deps: CreateSyncAppDeps,
  nextCheckpoint: () => string,
  mutations: MountMutationsRouteDeps['mutations'],
  topicMap: TopicMap | undefined
): MountMutationsRouteDeps {
  return {
    resolveAuth: deps.resolveAuth,
    getSql: deps.getSql,
    mutations,
    now: deps.now,
    createId: deps.createId,
    nextCheckpoint,
    ...(deps.pubsub !== undefined ? { pubsub: deps.pubsub } : {}),
    ...(deps.rowImageFanout === true ? { rowImageFanout: true } : {}),
    ...(topicMap !== undefined ? { topicMap } : {}),
    ...(deps.authorizeMutation !== undefined
      ? { authorize: productOnly(deps.authorizeMutation) }
      : {}),
    ...mutationFeatureOptions(deps),
    ...(deps.onCommitted === undefined
      ? {}
      : { onCommitted: deps.onCommitted }),
  };
}

export function createSyncApp(deps: CreateSyncAppDeps) {
  const nextCheckpoint =
    deps.nextCheckpoint ?? createMonotonicCheckpoint(deps.now).next;
  const mutations = withFrameworkMutations(deps.mutations);
  assertRunnersMatchContracts(deps.queries, deps.queryRunners ?? {});
  const app = new Hono<{ Variables: SyncSqlVariables }>();
  mountQueryRoutes(app, queryRouteOptions(deps, nextCheckpoint));
  mountMutationsRoute(
    app,
    mutationRouteOptions(
      deps,
      nextCheckpoint,
      mutations,
      withFrameworkTopicMap(deps.topicMap)
    )
  );
  return app;
}
