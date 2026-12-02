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
import type { QuerySubscriptionSpec } from '@pkgs/sync-engine-client-ts/subscription-runtime-types';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type {
  MutateResult,
  Mutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ObservableQuery,
  QueryParams,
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
  readonly hold: () => void;
  readonly heldCount: () => number;
  readonly release: (order?: readonly number[]) => Promise<void>;
  readonly queryLog: () => readonly string[];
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

export async function openResultWorld(
  options: { readonly startMs?: number; readonly rowImageFanout?: boolean } = {}
): Promise<ResultWorld> {
  const time = createHarnessClock({
    startMs: options.startMs ?? Date.UTC(2026, 0, 1),
  });
  const fabric = createPushFabric();
  const rng = createSeededRng(7n);
  const createServerId = createSeededCreateId(rng.fork('server').random);
  const actors = new Map<string, string>();
  const server = await openHarnessServer({
    now: time.clock.now,
    createId: createServerId,
    pubsub: fabric.serverPubSub,
    resolveAuth: (clientId) => ({
      actorId: actors.get(clientId.replace(/^device:/, '')) ?? 'server',
      deviceId: clientId,
      accountId: null,
      isAnon: false,
    }),
    mutationRegistry: exampleMutationRegistry,
    queryRegistry: exampleQueryRegistry,
    queryRunners: exampleResultRunners,
    localSchema: exampleLocalSchema,
    rowImageFanout: options.rowImageFanout !== false,
    topicMap: exampleTopicMap,
  });
  const clients: WorldClient[] = [];
  const openClient: ResultWorld['openClient'] = async (clientArgs) => {
    const deviceId = clientArgs.deviceId ?? `device-${clientArgs.actorId}`;
    actors.set(deviceId, clientArgs.actorId);
    const db = clientArgs.db ?? SqlClientImplBunSqlite.openMemory();
    const client = await createWorldClient({
      world: { time, server, fabric },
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
  readonly time: HarnessClockBundle;
  readonly server: HarnessServer;
  readonly fabric: ReturnType<typeof createPushFabric>;
};

type DeliveryMode = 'online' | 'offline' | 'hold';

type DeliveryGate = {
  readonly mode: () => DeliveryMode;
  readonly setMode: (next: DeliveryMode) => void;
  readonly held: HeldDelivery[];
  readonly through: <T>(compute: () => Promise<T>) => Promise<T>;
};

function createDeliveryGate(startOffline: boolean): DeliveryGate {
  let mode: DeliveryMode = startOffline ? 'offline' : 'online';
  const held: HeldDelivery[] = [];
  const through = async <T>(compute: () => Promise<T>): Promise<T> => {
    if (mode === 'offline') throw new HttpNetworkError('net::ERR_FAILED');
    const result = await compute();
    if (mode !== 'hold') return result;
    return new Promise<T>((resolve) => {
      held.push({ deliver: () => resolve(result) });
    });
  };
  return {
    mode: () => mode,
    setMode: (next) => {
      mode = next;
    },
    held,
    through,
  };
}

function worldMutationEnv(
  world: WorldInternals,
  actorId: string,
  deviceId: string
): () => {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string;
  readonly isAnon: boolean;
  readonly now: () => Date;
  readonly createId: () => string;
} {
  return () => ({
    actorId,
    deviceId,
    accountId: actorId,
    isAnon: false,
    now: () => new Date(world.time.clock.now()),
    createId: createSeededCreateId(createSeededRng(11n).fork(deviceId).random),
  });
}

function recordQueryRequests(
  queryLog: string[],
  requests: readonly { readonly name: string; readonly lastHash?: unknown }[]
): void {
  for (const request of requests) {
    queryLog.push(
      request.lastHash === undefined
        ? request.name
        : `${request.name}:conditional`
    );
  }
}

type WorldEngineArgs = {
  readonly world: WorldInternals;
  readonly db: SqlClient;
  readonly deviceId: string;
  readonly clientArgs: Parameters<ResultWorld['openClient']>[0];
  readonly gate: DeliveryGate;
  readonly queryLog: string[];
  readonly env: ReturnType<typeof worldMutationEnv>;
};

function openWorldEngine(args: WorldEngineArgs): Promise<SyncEngine> {
  const { world, db, deviceId, clientArgs, gate, queryLog, env } = args;
  return createLocalSyncEngine({
    db,
    localSchema: exampleLocalSchema,
    mutationRegistry: exampleMutationRegistry,
    getMutationEnv: env,
    getClientId: () => deviceId,
    sessionQueries: clientArgs.sessionQueries ?? [],
    postQueries: (requests) => {
      recordQueryRequests(queryLog, requests);
      return gate.through(() =>
        world.server.handlers.handleQuery(requests, deviceId)
      );
    },
    postMutations: (mutations) =>
      gate.through(() => world.server.handlers.handleMutations(mutations)),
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
      queryRegistry: exampleQueryRegistry,
      createPubSub: world.fabric.clientPubSub,
      getChannelsCtx: () => ({ actorId: clientArgs.actorId }),
      onBindTopicRefresh: () => undefined,
      rowImageFanout: true,
      topicMap: exampleTopicMap,
      defaultEntryChannel: exampleDefaultEntryChannel,
    },
  });
}

function createWorldLink(gate: DeliveryGate, queryLog: string[]): WorldLink {
  const { held } = gate;
  return {
    online: () => gate.setMode('online'),
    offline: () => gate.setMode('offline'),
    hold: () => gate.setMode('hold'),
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
  };
}

function observeWith<D extends ObservableQuery>(
  engine: SyncEngine,
  def: D,
  params: QueryParams<D>
): ObservedState<QueryValue<D>> {
  const watch = engine.openQuery(def, params);
  const history: QueryState<QueryValue<D>>[] = [];
  const stop = watch.subscribe(() => {
    history.push(watch.getSnapshot());
  });
  return {
    state: () => watch.getSnapshot(),
    history: () => history,
    stop,
  };
}

async function createWorldClient(args: {
  readonly world: WorldInternals;
  readonly db: SqlClient;
  readonly deviceId: string;
  readonly clientArgs: Parameters<ResultWorld['openClient']>[0];
}): Promise<WorldClient> {
  const { world, db, deviceId, clientArgs } = args;
  const gate = createDeliveryGate(clientArgs.startOffline === true);
  const queryLog: string[] = [];
  const env = worldMutationEnv(world, clientArgs.actorId, deviceId);
  const engine = await openWorldEngine({
    world,
    db,
    deviceId,
    clientArgs,
    gate,
    queryLog,
    env,
  });
  await engine.connect();
  const mutations = createMutationClient({
    db: engine.db,
    registry: exampleMutationRegistry,
    env: env(),
    ids: { clientId: deviceId },
    connectivity: { isOnline: () => gate.mode() !== 'offline' },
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
    link: createWorldLink(gate, queryLog),
    mutate: (mutation, mutationArgs) =>
      mutations.mutate(mutation, mutationArgs),
    observe: (def, params) => observeWith(engine, def, params),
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
