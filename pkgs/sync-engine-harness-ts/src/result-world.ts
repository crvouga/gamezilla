import type { HarnessClockBundle } from '@pkgs/clock-shared-ts/harness-clock';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { createLocalSyncEngine } from '@pkgs/sync-engine-client-ts/create-local-sync-engine';
import { createMutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import type { QuerySubscriptionSpec } from '@pkgs/sync-engine-client-ts/subscription-runtime';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { BlobStore } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import type {
  BlobChunkUpload,
  BlobTransport,
} from '@pkgs/sync-engine-results-shared-ts/blob-wire';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { ComposedQueryEnv } from '@pkgs/sync-engine-server-ts/run-result-query';
import type {
  MutateResult,
  Mutation,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ObservableQuery,
  QueryParams,
  QueryRegistry,
  QueryValue,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';
import type { RetentionLimits } from '@pkgs/sync-engine-snapshots-client-ts/result-retention';
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { exampleLocalSchema } from './local-schema';
import { exampleMutationRegistry, exampleQueryRegistry } from './registries';
import { exampleResultRunners } from './result-runners';
import type { HarnessServer } from './server';
import { openHarnessServer } from './server';
import { exampleDefaultEntryChannel, exampleTopicMap } from './topic-map';

export type HeldDelivery = { readonly deliver: () => void };

export type WorldLink = {
  readonly online: () => void;
  readonly offline: () => void;
  readonly loseResponses: () => void;
  readonly hold: () => void;
  readonly heldCount: () => number;
  readonly release: (order?: readonly number[]) => Promise<void>;
  readonly queryLog: () => readonly string[];
  readonly blobLog: () => readonly string[];
  readonly loseNextChunkResponses: (count: number) => void;
  readonly duplicateNextChunks: (count: number) => void;
  readonly corruptNextChunks: (count: number) => void;
};

export type PushMessageLog = {
  readonly topic: Topic;
  readonly data: unknown;
};

export type WorldPush = {
  readonly log: () => readonly PushMessageLog[];
  readonly deliver: (indexes?: readonly number[]) => Promise<void>;
  readonly deliverTwice: (index: number) => Promise<void>;
  readonly clearLog: () => void;
};

export type WorldClient = {
  readonly engine: SyncEngine;
  readonly db: SqlClient;
  readonly link: WorldLink;
  readonly mutate: <A>(mutation: Mutation<A>, args: A) => Promise<MutateResult>;
  readonly observe: <D extends ObservableQuery>(
    def: D,
    params: QueryParams<D>
  ) => ObservedState<QueryValue<D>>;
  readonly settle: () => Promise<void>;
  readonly suspend: () => Promise<void>;
  readonly close: () => Promise<void>;
};

export type ObservedState<R> = {
  readonly state: () => QueryState<R>;
  readonly history: () => readonly QueryState<R>[];
  readonly stop: () => void;
};

export type ResultWorld = {
  readonly time: HarnessClockBundle;
  readonly server: HarnessServer;
  readonly push: WorldPush;
  readonly openClient: (args: {
    readonly actorId: string;
    readonly deviceId?: string;
    readonly db?: SqlClient;
    readonly retention?: RetentionLimits;
    readonly sessionQueries?: readonly QuerySubscriptionSpec[];
    readonly reconcileIntervalMs?: number;
    readonly startOffline?: boolean;
  }) => Promise<WorldClient>;
  readonly serverRun: (query: Sql<Record<string, unknown>>) => Promise<void>;
  readonly serverNotify: (
    topics: readonly Topic[],
    tables: readonly string[]
  ) => Promise<void>;
  readonly dispose: () => Promise<void>;
};

const SETTLE_TURNS = 400;

export async function settleTurns(): Promise<void> {
  for (let turn = 0; turn < SETTLE_TURNS; turn += 1) await Promise.resolve();
}

type Subscriber = {
  readonly topic: Topic;
  readonly handler: (data: unknown) => void;
};

function createPushFabric() {
  const subscribers = new Set<Subscriber>();
  const log: PushMessageLog[] = [];
  const clientPubSub = (): PubSub => ({
    publish: async () => undefined,
    subscribe: (topic, handler) => {
      const entry = { topic, handler };
      subscribers.add(entry);
      return () => subscribers.delete(entry);
    },
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  });
  const serverPubSub: PubSub = {
    publish: async (topic, data) => {
      log.push({ topic, data });
    },
    subscribe: () => () => undefined,
    status: () => 'connected',
    onStatus: () => () => undefined,
    close: () => undefined,
  };
  const deliverOne = async (message: PushMessageLog): Promise<void> => {
    for (const entry of [...subscribers])
      if (entry.topic === message.topic) entry.handler(message.data);
    await settleTurns();
  };
  const push: WorldPush = {
    log: () => log,
    deliver: async (indexes) => {
      const chosen = indexes ?? log.map((_, index) => index);
      for (const index of chosen) {
        const message = log[index];
        if (message !== undefined) await deliverOne(message);
      }
    },
    deliverTwice: async (index) => {
      const message = log[index];
      if (message === undefined) return;
      await deliverOne(message);
      await deliverOne(message);
    },
    clearLog: () => {
      log.length = 0;
    },
  };
  return { clientPubSub, serverPubSub, push };
}

export type WorldExtension = {
  readonly mutations?: MutationRegistry;
  readonly queries?: QueryRegistry;
  readonly runners?: ResultRunnerRegistry;
  readonly executors?: MutationExecutorRegistry;
  readonly composed?: ComposedQueryEnv;
  readonly onOperationsAccepted?: () => void;
  readonly blobStore?: BlobStore;
};

type WorldRegistries = {
  readonly mutations: MutationRegistry;
  readonly queries: QueryRegistry;
};

type WorldOptions = {
  readonly startMs?: number;
  readonly rowImageFanout?: boolean;
  readonly time?: HarnessClockBundle;
  readonly extension?: WorldExtension;
};

function openWorldServer(args: {
  readonly time: HarnessClockBundle;
  readonly fabric: ReturnType<typeof createPushFabric>;
  readonly registries: WorldRegistries;
  readonly actors: ReadonlyMap<string, string>;
  readonly extension: WorldExtension;
  readonly rowImageFanout: boolean;
}): Promise<HarnessServer> {
  const { time, fabric, registries, actors, extension } = args;
  const createServerId = createSeededCreateId(
    createSeededRng(7n).fork('server').random
  );
  return openHarnessServer({
    now: time.clock.now,
    createId: createServerId,
    pubsub: fabric.serverPubSub,
    resolveAuth: (clientId) => {
      const deviceId = clientId.replace(/^device:/, '');
      const actorId = actors.get(deviceId);
      return {
        actorId: actorId ?? 'server',
        deviceId,
        accountId: actorId ?? null,
        isAnon: false,
      };
    },
    mutationRegistry: registries.mutations,
    queryRegistry: registries.queries,
    queryRunners: { ...exampleResultRunners, ...extension.runners },
    ...(extension.executors === undefined
      ? {}
      : { executors: extension.executors }),
    ...(extension.composed === undefined
      ? {}
      : { composed: extension.composed }),
    ...(extension.onOperationsAccepted === undefined
      ? {}
      : { onOperationsAccepted: extension.onOperationsAccepted }),
    ...(extension.blobStore === undefined
      ? {}
      : { blobStore: extension.blobStore }),
    localSchema: exampleLocalSchema,
    rowImageFanout: args.rowImageFanout,
    topicMap: exampleTopicMap,
  });
}

export async function openResultWorld(
  options: WorldOptions = {}
): Promise<ResultWorld> {
  const extension = options.extension ?? {};
  const registries: WorldRegistries = {
    mutations: { ...exampleMutationRegistry, ...extension.mutations },
    queries: { ...exampleQueryRegistry, ...extension.queries },
  };
  const time =
    options.time ??
    createHarnessClock({
      startMs: options.startMs ?? Date.UTC(2026, 0, 1),
    });
  const fabric = createPushFabric();
  const actors = new Map<string, string>();
  const server = await openWorldServer({
    time,
    fabric,
    registries,
    actors,
    extension,
    rowImageFanout: options.rowImageFanout !== false,
  });
  const clients: WorldClient[] = [];
  const openClient: ResultWorld['openClient'] = async (clientArgs) => {
    const deviceId = clientArgs.deviceId ?? `device-${clientArgs.actorId}`;
    actors.set(deviceId, clientArgs.actorId);
    const db = clientArgs.db ?? SqlClientImplBunSqlite.openMemory();
    const client = await createWorldClient({
      world: { time, server, fabric, registries },
      db,
      deviceId,
      clientArgs,
    });
    clients.push(client);
    return client;
  };
  return {
    time,
    server,
    push: fabric.push,
    openClient,
    serverRun: async (query) => {
      await server.db.run(query);
    },
    serverNotify: (topics, tables) =>
      server.notifyFanout({ topics, tables, label: 'world' }),
    dispose: async () => {
      for (const client of clients) await client.close().catch(() => undefined);
      await server.dispose();
    },
  };
}

type WorldInternals = {
  readonly registries: WorldRegistries;
  readonly time: HarnessClockBundle;
  readonly server: HarnessServer;
  readonly fabric: ReturnType<typeof createPushFabric>;
};

type LinkMode = 'online' | 'offline' | 'hold' | 'lose_response';

type BlobFaults = {
  loseChunkResponses: number;
  duplicateChunks: number;
  corruptChunks: number;
};

function createLink(startOffline: boolean) {
  let mode: LinkMode = startOffline ? 'offline' : 'online';
  const held: HeldDelivery[] = [];
  const queryLog: string[] = [];
  const blobLog: string[] = [];
  const blobFaults: BlobFaults = {
    loseChunkResponses: 0,
    duplicateChunks: 0,
    corruptChunks: 0,
  };
  const through = async <T>(compute: () => Promise<T>): Promise<T> => {
    if (mode === 'offline') throw new HttpNetworkError('net::ERR_FAILED');
    const result = await compute();
    if (mode === 'lose_response') throw new HttpNetworkError('net::ERR_FAILED');
    if (mode !== 'hold') return result;
    return new Promise<T>((resolve) => {
      held.push({ deliver: () => resolve(result) });
    });
  };
  const setMode = (next: LinkMode) => () => {
    mode = next;
  };
  const link: WorldLink = {
    online: setMode('online'),
    offline: setMode('offline'),
    loseResponses: setMode('lose_response'),
    hold: setMode('hold'),
    heldCount: () => held.length,
    release: async (order) => {
      const chosen = order ?? held.map((_, index) => index);
      const deliveries = chosen.map((index) => held[index]);
      held.length = 0;
      for (const delivery of deliveries) {
        delivery?.deliver();
        await settleTurns();
      }
    },
    queryLog: () => queryLog,
    blobLog: () => blobLog,
    loseNextChunkResponses: (count) => {
      blobFaults.loseChunkResponses = count;
    },
    duplicateNextChunks: (count) => {
      blobFaults.duplicateChunks = count;
    },
    corruptNextChunks: (count) => {
      blobFaults.corruptChunks = count;
    },
  };
  return {
    link,
    through,
    queryLog,
    blobLog,
    blobFaults,
    isOnline: () => mode !== 'offline',
  };
}

type LinkParts = ReturnType<typeof createLink>;

function createBlobTransport(
  serverBlobs: BlobTransport,
  parts: LinkParts
): BlobTransport {
  const { through, blobLog, blobFaults } = parts;
  return {
    putChunk: (chunk: BlobChunkUpload) =>
      through(async () => {
        blobLog.push(`chunk:${chunk.id}:${String(chunk.index)}`);
        if (blobFaults.corruptChunks > 0) {
          blobFaults.corruptChunks -= 1;
          const damaged = new Uint8Array(chunk.bytes);
          damaged[0] = (damaged[0] ?? 0) ^ 0xff;
          await serverBlobs.putChunk({ ...chunk, bytes: damaged });
          return;
        }
        await serverBlobs.putChunk(chunk);
        if (blobFaults.duplicateChunks > 0) {
          blobFaults.duplicateChunks -= 1;
          blobLog.push(`chunk:${chunk.id}:${String(chunk.index)}:again`);
          await serverBlobs.putChunk(chunk);
        }
        if (blobFaults.loseChunkResponses > 0) {
          blobFaults.loseChunkResponses -= 1;
          throw new HttpNetworkError('net::ERR_FAILED');
        }
      }),
    status: (id) =>
      through(async () => {
        blobLog.push(`status:${id}`);
        return serverBlobs.status(id);
      }),
    complete: (id) =>
      through(async () => {
        blobLog.push(`complete:${id}`);
        return serverBlobs.complete(id);
      }),
  };
}

type WorldClientArgs = {
  readonly world: WorldInternals;
  readonly db: SqlClient;
  readonly deviceId: string;
  readonly clientArgs: Parameters<ResultWorld['openClient']>[0];
};

type WorldEnv = ReturnType<ReturnType<typeof worldEnv>>;

function worldEnv(args: WorldClientArgs) {
  const { world, deviceId, clientArgs } = args;
  return () => ({
    actorId: clientArgs.actorId,
    deviceId,
    accountId: clientArgs.actorId,
    isAnon: false,
    now: () => new Date(world.time.clock.now()),
    createId: createSeededCreateId(createSeededRng(11n).fork(deviceId).random),
  });
}

function openWorldEngine(
  args: WorldClientArgs,
  parts: LinkParts,
  env: () => WorldEnv
): Promise<SyncEngine> {
  const { world, db, deviceId, clientArgs } = args;
  const blobs = createBlobTransport(
    world.server.blobTransport(deviceId),
    parts
  );
  return createLocalSyncEngine({
    db,
    localSchema: exampleLocalSchema,
    mutationRegistry: world.registries.mutations,
    getMutationEnv: env,
    getClientId: () => deviceId,
    sessionQueries: clientArgs.sessionQueries ?? [],
    postQueries: (requests) => {
      for (const request of requests)
        parts.queryLog.push(
          request.lastHash === undefined
            ? request.name
            : `${request.name}:conditional`
        );
      return parts.through(() =>
        world.server.handlers.handleQuery(requests, deviceId)
      );
    },
    postMutations: (mutations) =>
      parts.through(() => world.server.handlers.handleMutations(mutations)),
    blobs,
    isAuthRevoked: () => false,
    deleteDatabase: async () => undefined,
    now: world.time.clock.now,
    timers: world.time.timers,
    createId: env().createId,
    reconcileIntervalMs: clientArgs.reconcileIntervalMs ?? 0,
    ...(clientArgs.retention === undefined
      ? {}
      : { retention: clientArgs.retention }),
    push: {
      queryRegistry: world.registries.queries,
      createPubSub: world.fabric.clientPubSub,
      getChannelsCtx: () => ({ actorId: clientArgs.actorId }),
      onBindTopicRefresh: () => undefined,
      rowImageFanout: true,
      topicMap: exampleTopicMap,
      defaultEntryChannel: exampleDefaultEntryChannel,
    },
  });
}

function observeQuery<D extends ObservableQuery>(
  engine: SyncEngine,
  def: D,
  params: QueryParams<D>
): ObservedState<QueryValue<D>> {
  const watch = engine.openQuery(def, params);
  const history: QueryState<QueryValue<D>>[] = [];
  const stop = watch.subscribe(() => history.push(watch.getSnapshot()));
  return {
    state: () => watch.getSnapshot(),
    history: () => history,
    stop,
  };
}

async function createWorldClient(args: WorldClientArgs): Promise<WorldClient> {
  const { world, db, deviceId } = args;
  const parts = createLink(args.clientArgs.startOffline === true);
  const env = worldEnv(args);
  const engine = await openWorldEngine(args, parts, env);
  await engine.connect();
  const mutations = createMutationClient({
    db: engine.db,
    registry: world.registries.mutations,
    env: env(),
    ids: { clientId: deviceId },
    connectivity: { isOnline: parts.isOnline },
    createId: env().createId,
    onQueued: ({ mutation, args: mutationArgs, capture }) => {
      engine.wakeUploads();
      engine.notifyLocalMutation(mutation, mutationArgs, capture);
    },
  });
  engine.registerMutationDrain(() => mutations.drain());
  return {
    engine,
    db,
    link: parts.link,
    mutate: (mutation, mutationArgs) =>
      mutations.mutate(mutation, mutationArgs),
    observe: (def, params) => observeQuery(engine, def, params),
    settle: settleTurns,
    suspend: async () => {
      await engine.disconnect();
    },
    close: async () => {
      await engine.disconnect();
      await db.disconnect();
    },
  };
}
