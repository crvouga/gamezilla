import type { Client } from '@libs/app-root-client-ts/create-client';
import { readEmbeddedHref } from '@libs/app-root-shared-ts/embedded-href';
import type { HarnessBrowser } from '@libs/harness-ts/browser';
import type { Harness } from '@libs/harness-ts/create-harness';
import {
  nextHarnessNodeId,
  normalizeHarnessNodeId,
} from '@libs/harness-ts/node-name';
import { harnessActorApp } from '@libs/harness-ts/solid-actor-root';
import type {
  ProductHarnessActor,
  ProductHarnessEmulatorElement,
  ProductHarnessMemoryHistory,
  ProductHarnessPaletteCommand,
  ProductHarnessSession,
} from '@pkgs/harness-console-shared-ts/ports';
import { createProductHarnessLogBuffer } from '@pkgs/harness-console-shared-ts/product-harness-log-buffer';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { createInMemoryPublishOnlyPubSub } from '@pkgs/pubsub-root-shared-ts/in-memory';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import { memoryHistory } from '@solidjs/router';
import { sessionEmulators } from './notifications-emulator';
import { bestEffortFailures } from './product-harness-best-effort';
import {
  type Breathe,
  breathingFetch,
} from './product-harness-breathing-fetch';
import {
  captureCheckpoint,
  restoreCheckpoint,
} from './product-harness-checkpoint';
import { createProductHarnessChessCommands } from './product-harness-chess-seed';
import { buildSnapshotLoadCommands } from './product-harness-fault-commands';
import { loggingFetch } from './product-harness-logging-fetch';
import {
  exportProductHarnessSqlBytes,
  productHarnessClock,
  type SessionApiAttachArgs,
  sessionLifecycleMethods,
  sessionSubscriptionMethods,
} from './product-harness-session-api';
import { makeProductHarnessPubSubNode } from './product-harness-session-nodes';
import {
  addProductHarnessServer,
  bindLoadBalancerRouteLogs,
  makeProductHarnessLoadBalancerNode,
  refreshProductHarnessServers,
  removeProductHarnessServer,
} from './product-harness-session-servers';
import { snapshotSessionMethods } from './product-harness-session-snapshot-api';
import type { SessionMaps } from './product-harness-session-teardown';
import {
  detachClientsForSnapshotLoad,
  fireDomainWake,
  notify,
  refreshRoomMap,
  removeClient,
  runQuiet,
} from './product-harness-session-teardown';
import type { SnapshotSessionCtx } from './product-harness-snapshots';
import {
  listProductHarnessSnapshots,
  loadProductHarnessSnapshot,
} from './product-harness-snapshots';
import { installProductHarnessStickyAutosave } from './product-harness-sticky-autosave';

const DEFAULT_CLIENT_IDS = ['client-a', 'client-b'] as const;

export type BootProductHarnessOptions = {
  readonly skipSnapshotLoad?: boolean;
  readonly runtime?: 'in-process' | 'bun-webview';
};

export type ProductHarnessSessionBuildArgs = {
  readonly harness: Harness;
  readonly balancerLogs: ReturnType<typeof createProductHarnessLogBuffer>;
  readonly pubsubLogs: ReturnType<typeof createProductHarnessLogBuffer>;
  readonly roomLogs: ReturnType<typeof createProductHarnessLogBuffer>;
  readonly snapshotStore: ObjectStore;
  readonly disposeTick: () => void;
  readonly getClockPaused: () => boolean;
  readonly setClockPaused: (paused: boolean) => void;
  readonly skipSnapshotLoad?: boolean;
  readonly bindDomainWake?: (fire: (label: string) => void) => void;
  readonly actorWebOrigin?: string;
  readonly seedFreshWorld?: () => Promise<readonly string[]>;
  readonly breathe: Breathe;
  readonly emulatorDashboardUrl: (emulator: string) => string | null;
  readonly openNotifications?: () => ProductHarnessEmulatorElement;
};

async function freshClientIds(
  args: ProductHarnessSessionBuildArgs
): Promise<readonly string[]> {
  if (args.seedFreshWorld === undefined) return DEFAULT_CLIENT_IDS;
  try {
    return await args.seedFreshWorld();
  } catch {
    return DEFAULT_CLIENT_IDS;
  }
}

function liveToActor(args: {
  id: string;
  live: Client;
  logs: ReturnType<typeof createProductHarnessLogBuffer>;
  sqlClient: ProductHarnessActor['sqlClient'];
  history: ProductHarnessMemoryHistory;
  browser: HarnessBrowser;
  actorWebOrigin?: string;
}): ProductHarnessActor {
  return {
    id: args.id,
    address: args.id,
    sqlClient: args.sqlClient,
    logs: args.logs,
    view:
      args.actorWebOrigin !== undefined
        ? { kind: 'url', url: args.actorWebOrigin }
        : {
            kind: 'solid',
            App: harnessActorApp({
              live: args.live,
              browser: args.browser,
              isolateStyles: true,
            }),
            history: args.history,
          },
  };
}

async function createSeededMemoryHistory(
  live: Client
): Promise<ProductHarnessMemoryHistory> {
  const history = memoryHistory();
  const saved = await readEmbeddedHref(live.env.kv);
  if (saved !== null && saved !== history.get()) {
    history.set({ value: saved, replace: true });
  }
  return history;
}

async function runProductHarnessCommand(
  buildArgs: ProductHarnessSessionBuildArgs,
  maps: SessionMaps,
  commands: ReturnType<typeof createProductHarnessChessCommands>,
  id: string
): Promise<void> {
  const cmd = commands.find((c) => c.id === id);
  if (cmd === undefined) throw new Error(`unknown command '${id}'`);
  const publishPeer = createInMemoryPublishOnlyPubSub({
    bus: buildArgs.harness.pubSubBus,
    logger: createLogger({
      name: 'product-harness:pubsub',
      now: () => buildArgs.harness.clock.now(),
    }),
  });
  try {
    await cmd.run({
      serverSql: buildArgs.harness.serverSql.sqlClient,
      now: () => buildArgs.harness.clock.now(),
      createId: buildArgs.harness.server.createId,
      setTimeout: (fn, ms) =>
        buildArgs.harness.server.timers.setTimeout(fn, ms),
      notifySyncWake: async (wake) => {
        await notifyChannels({
          pubsub: publishPeer,
          sql: buildArgs.harness.serverSql.sqlClient,
          topics: wake.topics,
          now: () => buildArgs.harness.clock.now(),
          ...(wake.tables !== undefined && wake.tables.length > 0
            ? { tables: wake.tables }
            : {}),
          label: wake.label,
        });
      },
    });
  } finally {
    publishPeer.close();
  }
  fireDomainWake(maps, 'command');
}

function nextClientId(clients: Map<string, ProductHarnessActor>): string {
  return nextHarnessNodeId('client', new Set(clients.keys()));
}

async function spawnClient(
  args: ProductHarnessSessionBuildArgs,
  maps: SessionMaps,
  id?: string
): Promise<ProductHarnessActor> {
  const instanceId =
    id === undefined || id.trim() === ''
      ? nextClientId(maps.clients)
      : normalizeHarnessNodeId(id, 'client');
  if (maps.clients.has(instanceId)) {
    throw new Error(`harness client '${instanceId}' already exists`);
  }
  args.harness.restart(instanceId);
  const actorLogs = createProductHarnessLogBuffer();
  const base = await args.harness.client(instanceId);
  const live = await args.harness.spawnClient(instanceId, {
    ...base,
    server: loggingFetch(
      breathingFetch(base.server, args.breathe),
      actorLogs,
      args.balancerLogs,
      () => args.harness.clock.now()
    ),
  });
  await live.env.openSqlClient();
  const handle = args.harness.clientSql(instanceId);
  if (handle === undefined) {
    throw new Error(`harness client '${instanceId}' SQL missing`);
  }
  maps.lives.set(instanceId, live);
  const history = await createSeededMemoryHistory(live);
  const actor = liveToActor({
    id: instanceId,
    live,
    logs: actorLogs,
    sqlClient: handle.sqlClient,
    history,
    browser: args.harness.browser(instanceId),
    ...(args.actorWebOrigin !== undefined
      ? { actorWebOrigin: args.actorWebOrigin }
      : {}),
  });
  maps.clients.set(instanceId, actor);
  notify(maps);
  fireDomainWake(maps, 'spawn');
  return actor;
}

function makeSnapshotCtx(
  args: ProductHarnessSessionBuildArgs,
  maps: SessionMaps
): () => SnapshotSessionCtx {
  return () => ({
    store: args.snapshotStore,
    harness: args.harness,
    clock: args.harness.clock,
    scheduler: args.harness.scheduler,
    roomNode: args.harness.roomNode,
    serverHandle: args.harness.serverSql,
    clientSqlByAddress: new Map(),
    maps: {
      clients: maps.clients,
      lives: maps.lives,
    },
    getClockPaused: args.getClockPaused,
    setClockPaused: args.setClockPaused,
    spawnClient: (nextId?: string) => spawnClient(args, maps, nextId),
    refreshServers: () => {
      refreshProductHarnessServers(args.harness, maps);
    },
    detachClientsForSnapshotLoad: () =>
      detachClientsForSnapshotLoad(args.harness, maps),
    notify: () => notify(maps),
    endSnapshotRestoring: () => {
      maps.snapshotRestoring = false;
    },
    runQuiet: (fn) => runQuiet(maps, fn),
  });
}

function attachSessionApi(api: SessionApiAttachArgs): ProductHarnessSession {
  const { args: buildArgs, maps, commands } = api;
  const session: ProductHarnessSession = {
    clock: productHarnessClock(buildArgs.harness, maps.recordFailure),
    crash: (id) => buildArgs.harness.crash(id),
    restart: (id) => buildArgs.harness.restart(id),
    partition: (a, b) => buildArgs.harness.partition(a, b),
    heal: (a, b) => buildArgs.harness.heal(a, b),
    clients: maps.clients,
    servers: maps.servers,
    loadBalancer: api.loadBalancer,
    pubsub: makeProductHarnessPubSubNode(
      buildArgs.harness.pubSubBus,
      buildArgs.pubsubLogs
    ),
    rooms: maps.rooms,
    get emulators() {
      return sessionEmulators(buildArgs);
    },
    get revision() {
      return maps.revision;
    },
    get snapshotEpoch() {
      return maps.snapshotEpoch;
    },
    get snapshotRestoring() {
      return maps.snapshotRestoring;
    },
    addClient: (id) => spawnClient(buildArgs, maps, id),
    removeClient: (id) => removeClient(buildArgs.harness, maps, id),
    addServer: (id) => addProductHarnessServer(buildArgs.harness, maps, id),
    removeServer: (id) =>
      removeProductHarnessServer(buildArgs.harness, maps, id),
    listCommands: () => commands,
    runCommand: (id) => runProductHarnessCommand(buildArgs, maps, commands, id),
    captureCheckpoint: (label) => captureCheckpoint(api.snapshotCtx(), label),
    restoreCheckpoint: (cp) => restoreCheckpoint(api.snapshotCtx(), cp),
    setClockPaused: buildArgs.setClockPaused,
    isClockPaused: buildArgs.getClockPaused,
    exportSqlBytes: () => exportProductHarnessSqlBytes(buildArgs.harness, maps),
    ...sessionSubscriptionMethods(maps),
    ...sessionLifecycleMethods(api),
    ...snapshotSessionMethods({
      snapshotStore: buildArgs.snapshotStore,
      sessionRef: api.sessionRef,
      snapshotCtx: api.snapshotCtx,
      getSnapshotLoads: api.getSnapshotLoads,
      setSnapshotLoads: api.setSnapshotLoads,
      commands,
      notify: () => notify(maps),
      fireDomainWake: (label) => fireDomainWake(maps, label),
    }),
  };
  return session;
}

async function restoreNewestCompatibleSnapshot(
  args: ProductHarnessSessionBuildArgs,
  maps: SessionMaps
): Promise<boolean> {
  const snaps = await listProductHarnessSnapshots(args.snapshotStore);
  const compatible = snaps.filter((s) => s.compatible);
  if (compatible.length === 0) return false;
  const newest = compatible.reduce((best, s) =>
    s.createdAtMs > best.createdAtMs ? s : best
  );
  await loadProductHarnessSnapshot(makeSnapshotCtx(args, maps)(), newest.id);
  return true;
}

async function bootClients(
  args: ProductHarnessSessionBuildArgs,
  maps: SessionMaps,
  session: ProductHarnessSession,
  setSnapshotLoads: (cmds: ProductHarnessPaletteCommand[]) => void
): Promise<void> {
  let restored = false;
  if (args.skipSnapshotLoad !== true) {
    try {
      restored = await restoreNewestCompatibleSnapshot(args, maps);
      setSnapshotLoads(await buildSnapshotLoadCommands(session));
    } catch (error) {
      maps.recordFailure('snapshot restore at boot', error);
    }
  }
  if (!restored && maps.clients.size === 0) {
    for (const id of await freshClientIds(args)) {
      await spawnClient(args, maps, id);
    }
  }
}

function createSessionMaps(args: ProductHarnessSessionBuildArgs): SessionMaps {
  return {
    clients: new Map(),
    lives: new Map(),
    servers: new Map(),
    serverLogs: new Map(),
    rooms: new Map(),
    listeners: new Set(),
    revision: 0,
    snapshotEpoch: 0,
    snapshotRestoring: false,
    quietDepth: 0,
    domainWakeListeners: new Set(),
    recordFailure: bestEffortFailures(() => args.harness.clock.now()),
  };
}

function bindHarnessSubscriptions(
  args: ProductHarnessSessionBuildArgs,
  maps: SessionMaps
): () => void {
  const unsubRooms = args.harness.roomNode.subscribe(() =>
    refreshRoomMap(args.harness.roomNode, maps, args.roomLogs)
  );
  const unsubRoutes = bindLoadBalancerRouteLogs({
    harness: args.harness,
    maps,
    balancerLogs: args.balancerLogs,
  });
  return () => {
    unsubRooms();
    unsubRoutes();
  };
}

export async function buildProductHarnessSession(
  args: ProductHarnessSessionBuildArgs
): Promise<ProductHarnessSession> {
  const maps = createSessionMaps(args);
  args.bindDomainWake?.((label) => fireDomainWake(maps, label));
  let disposed = false;
  const markDisposed = () => {
    disposed = true;
  };
  const unsubHarness = bindHarnessSubscriptions(args, maps);
  refreshProductHarnessServers(args.harness, maps);

  const commands = createProductHarnessChessCommands();
  let snapshotLoadCommands: ProductHarnessPaletteCommand[] = [];
  const sessionRef: { current: ProductHarnessSession | null } = {
    current: null,
  };
  let stopAutosave = (): void => {};

  const snapshotCtx = makeSnapshotCtx(args, maps);
  const session = attachSessionApi({
    args,
    maps,
    commands,
    loadBalancer: makeProductHarnessLoadBalancerNode(
      args.harness,
      args.balancerLogs
    ),
    sessionRef,
    snapshotCtx,
    getSnapshotLoads: () => snapshotLoadCommands,
    setSnapshotLoads: (cmds) => {
      snapshotLoadCommands = cmds;
    },
    markDisposed,
    unsubRooms: unsubHarness,
    stopAutosave: () => {
      stopAutosave();
    },
    disposed: () => disposed,
  });
  sessionRef.current = session;
  await bootClients(args, maps, session, (cmds) => {
    snapshotLoadCommands = cmds;
  });
  stopAutosave = installProductHarnessStickyAutosave({
    session,
    timers: args.harness.server.timers,
    snapshotCtx,
    disposed: () => disposed,
    recordFailure: maps.recordFailure,
  });
  return session;
}
