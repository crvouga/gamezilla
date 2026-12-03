import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { Client } from '@libs/app-root-client-ts/create-client';
import { createClient } from '@libs/app-root-client-ts/create-client';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { NotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import { createNotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { createInMemoryBus } from '@pkgs/pubsub-root-shared-ts/in-memory';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { HarnessAccountReadyDelays } from './account-ready-delay';
import { createHarnessAccountReadyDelays } from './account-ready-delay';
import type { HarnessAppBuilds } from './app-build';
import { createHarnessAppBuilds } from './app-build';
import type { HarnessBillingProviders } from './billing';
import {
  harnessMembershipBilling,
  openHarnessBillingProviders,
} from './billing';
import type { HarnessBrowser } from './browser';
import { browserLookup } from './browser';
import { makeHarnessClientEnv } from './client-env';
import { createHarnessClientNamespaces } from './client-namespace';
import type { HarnessComposition, HarnessRoomNode } from './composition';
import { type HarnessEmulator, harnessEmulators } from './emulators';
import { harnessAuthProvider } from './harness-auth-provider';
import { buildServerEnv } from './harness-server-env';
import { serverHandles } from './harness-server-handles';
import type { HarnessIdps } from './idp';
import {
  addHarnessIdpAccounts,
  createHarnessIdps,
  HARNESS_APPLE_IDP_ID,
  harnessAppleClientKeys,
  harnessIdpFetchFrom,
} from './idp';
import type { HarnessLoadBalancer } from './load-balancer';
import { createHarnessLoadBalancer } from './load-balancer';
import { compositionMigratePostgres } from './migrate-composition';
import { createHarnessNet } from './net';
import { createHarnessRooms } from './room-services';
import type { HarnessServerEgress } from './server-egress';
import { createHarnessServerEgress } from './server-egress';
import type { HarnessServerNodes, Server } from './server-nodes';
import {
  createHarnessServerNodes,
  HARNESS_PRIMARY_SERVER_ID,
} from './server-nodes';
import { sessionSeed, sessionSql } from './session-defaults';
import {
  buildSharedServerServices,
  type SharedServerServices,
} from './shared-server-services';
import {
  openFreshHarnessServerSql,
  openHarnessServerSqlFromSeedBytes,
} from './sql';
import type { HarnessSql } from './sql-types';
import type { HarnessSyntheticUserDevices } from './synthetic-user-devices';
import { createHarnessSyntheticUserDevices } from './synthetic-user-devices';
import type { HarnessTeamRules } from './team-rules';
import { createHarnessTeamRules } from './team-rules';

export type CreateHarnessOptions = {
  readonly clientConfigOwner?: 'this-server' | 'external';
  readonly serverEvents?: PubSub;
  readonly serverRooms?: RoomServicePort;
  readonly sharedDataStore?: ServerEnv['blob'];
  readonly secretValues?: Readonly<Record<string, string>>;
  readonly composition: HarnessComposition;
  readonly timers?: Timers;
  readonly serverSql?: HarnessSql;
  readonly serverSqlSeedBytes?: Uint8Array;
};

type UnderlyingScheduler = Session['scheduler']['underlying'];

export type Harness = {
  readonly session: Session;
  readonly composition: HarnessComposition;
  readonly server: ServerEnv;
  readonly clock: Clock;
  readonly scheduler: UnderlyingScheduler;
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly net: ReturnType<typeof createHarnessNet>;
  readonly loadBalancer: HarnessLoadBalancer;
  readonly idps: HarnessIdps;
  readonly billing: HarnessBillingProviders | null;
  readonly notifications: NotificationGate;
  emulators(): readonly HarnessEmulator[];
  readonly teamRules: HarnessTeamRules;
  client(id: string): Promise<ClientEnv>;
  clientNamespace(id: string): string;
  browser(id: string): HarnessBrowser;
  spawnServer(id?: string): Promise<Server>;
  dropServer(id: string): Promise<void>;
  serverIds(): readonly string[];
  serverEnv(id: string): ServerEnv | undefined;
  setAdminAccounts(accountIds: readonly string[]): Promise<void>;
  outboxConsumers(): OutboxConsumerRegistry;
  authorizeServerMutation(): MutationAuthorize;
  spawnClient(id: string, env?: ClientEnv): Promise<Client>;
  dropClient(id: string): Promise<void>;
  clientIds(): readonly string[];
  bumpClientEpoch(): void;
  readonly appBuilds: HarnessAppBuilds;
  setAccountReadyDelay(id: string, delayMs: number): void;
  hostSyntheticUser(id: string): void;
  damageDeviceData(id: string): void;
  unansweredServerRequests(): readonly string[];
  crash(id: string): void;
  restart(id: string): void;
  partition(a: string, b: string): void;
  heal(a?: string, b?: string): void;
  drainServerFetch(): Promise<void>;
  dispose(): Promise<void>;
  readonly roomNode: HarnessRoomNode;
  readonly setRoomNamespace: HarnessServerNodes['setRoomNamespace'];
  readonly setPubSubNamespace: HarnessServerNodes['setPubSubNamespace'];
  readonly serverSql: HarnessSql;
  clientSql(id: string): HarnessSql | undefined;
};

type HarnessKernel = {
  readonly session: Session;
  readonly composition: HarnessComposition;
  readonly idps: HarnessIdps;
  readonly billing: HarnessBillingProviders | null;
  readonly notifications: NotificationGate;
  readonly emulators: () => readonly HarnessEmulator[];
  readonly teamRules: HarnessTeamRules;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly net: ReturnType<typeof createHarnessNet>;
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly serverSql: HarnessSql;
  readonly roomNode: HarnessRoomNode;
  readonly servers: HarnessServerNodes;
  readonly loadBalancer: HarnessLoadBalancer;
  readonly primaryEnv: ServerEnv;
  readonly appBuilds: HarnessAppBuilds;
  readonly accountReadyDelays: HarnessAccountReadyDelays;
  readonly syntheticUserDevices: HarnessSyntheticUserDevices;
  readonly unusableDeviceData: Set<string>;
  readonly serverEgress: HarnessServerEgress;
  readonly disposed: { value: boolean };
};

async function openServerSql(
  session: Session,
  opts: CreateHarnessOptions
): Promise<HarnessSql> {
  const clock = session.ports.clock;
  if (opts.serverSql !== undefined) return opts.serverSql;
  const fromPorts = sessionSql(session);
  if (fromPorts !== undefined) return fromPorts;
  if (opts.serverSqlSeedBytes !== undefined) {
    return openHarnessServerSqlFromSeedBytes(
      'harness_server',
      clock,
      opts.serverSqlSeedBytes
    );
  }
  const serverSql = await openFreshHarnessServerSql('harness_server', clock);
  const pool = serverSql.pool;
  assert.defined(
    pool,
    'createHarness: server handle requires pool for migrate'
  );
  await compositionMigratePostgres(opts.composition)({
    sqlClient: serverSql.sqlClient,
    pool,
    now: clock.now,
  });
  return serverSql;
}

function serverEnvBuilder(deps: {
  readonly serverEvents: PubSub | undefined;
  readonly session: Session;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly shared: SharedServerServices;
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly idps: HarnessIdps;
  readonly net: ReturnType<typeof createHarnessNet>;
  readonly billing: HarnessBillingProviders | null;
  readonly egress: HarnessServerEgress;
  readonly notifications: NotificationGate;
}): (id: string) => Promise<ServerEnv> {
  const { session, idps, net, billing } = deps;
  return (id) =>
    Promise.resolve(
      buildServerEnv({
        id,
        session,
        seed: deps.seed,
        timers: deps.timers,
        shared: deps.shared,
        pubSubBus: deps.pubSubBus,
        serverEvents: deps.serverEvents,
        notifications: deps.notifications,
        vendorFetch: harnessIdpFetchFrom({
          idps,
          net,
          from: id,
          onUnanswered: deps.egress.record,
        }),
        billing: harnessMembershipBilling({
          billing,
          net,
          from: id,
          clock: session.ports.clock,
        }),
      })
    );
}

function sharedServerServices(
  opts: CreateHarnessOptions,
  deps: Omit<
    Parameters<typeof buildSharedServerServices>[0],
    'secretValues' | 'auth' | 'sharedDataStore'
  >
): SharedServerServices {
  return buildSharedServerServices({
    ...(opts.secretValues === undefined
      ? {}
      : { secretValues: opts.secretValues }),
    ...(opts.sharedDataStore === undefined
      ? {}
      : { sharedDataStore: opts.sharedDataStore }),
    auth: harnessAuthProvider(opts.composition),
    ...deps,
  });
}

function createHarnessDeviceState() {
  return {
    appBuilds: createHarnessAppBuilds(),
    accountReadyDelays: createHarnessAccountReadyDelays(),
    syntheticUserDevices: createHarnessSyntheticUserDevices(),
    unusableDeviceData: new Set<string>(),
  };
}

async function openKernelNotifiers(args: {
  readonly composition: HarnessComposition;
  readonly session: Session;
  readonly timers: Timers;
  readonly toApi: (netNode: string) => ServerHttp;
}): Promise<{
  readonly notifications: NotificationGate;
  readonly billing: HarnessBillingProviders | null;
}> {
  const notifications = createNotificationGate({ timers: args.timers });
  const billing = await openHarnessBillingProviders({
    offer: args.composition.billingOffer,
    clock: args.session.ports.clock,
    timers: args.timers,
    toApi: args.toApi,
    notifications,
  });
  return { notifications, billing };
}

async function bootHarnessKernel(
  session: Session,
  opts: CreateHarnessOptions
): Promise<HarnessKernel> {
  const { composition, serverRooms } = opts;
  const seed = sessionSeed(session);
  const timers = opts.timers ?? session.ports.timers;
  const net = createHarnessNet({
    isPartitioned: (a, b) => session.network.isPartitioned(a, b),
  });
  const pubSubBus = createInMemoryBus();
  const appleKeys = await harnessAppleClientKeys();
  const idps = createHarnessIdps({
    clock: session.ports.clock,
    appleKeys,
    toApi: () => loadBalancer.fetchFrom(HARNESS_APPLE_IDP_ID),
  });
  const serverSql = await openServerSql(session, opts);
  const teamRules = createHarnessTeamRules(session.ports.clock);
  const shared = sharedServerServices(opts, {
    serverSql,
    appleKeys,
    clock: session.ports.clock,
    moderation: teamRules.moderation,
  });
  const { notifications, billing } = await openKernelNotifiers({
    composition,
    session,
    timers,
    toApi: (node) => loadBalancer.fetchFrom(node),
  });
  const roomPorts = { session, composition, seed, timers, serverSql };
  const { roomNode, rooms } = createHarnessRooms({ ...roomPorts, serverRooms });
  const disposed = { value: false };
  const serverEgress = createHarnessServerEgress();
  const servers = createHarnessServerNodes({
    clientConfigOwner: opts.clientConfigOwner ?? 'this-server',
    composition,
    rooms,
    serverSql: serverSql.sqlClient,
    buildEnv: serverEnvBuilder({
      session,
      seed,
      timers,
      shared,
      pubSubBus,
      idps,
      net,
      billing,
      egress: serverEgress,
      serverEvents: opts.serverEvents,
      notifications,
    }),
    disposed: () => disposed.value,
  });
  const loadBalancer = createHarnessLoadBalancer({
    net,
    now: () => session.ports.clock.now(),
    listBackends: () => servers.backends(),
  });
  return {
    session,
    composition,
    idps,
    billing,
    notifications,
    emulators: () =>
      harnessEmulators({ idps, billing, shared: shared.emulators }),
    teamRules,
    seed,
    timers,
    net,
    pubSubBus,
    serverSql,
    roomNode,
    servers,
    loadBalancer,
    primaryEnv: await servers.ensureEnv(HARNESS_PRIMARY_SERVER_ID),
    ...createHarnessDeviceState(),
    serverEgress,
    disposed,
  };
}

async function disposeHarness(args: {
  readonly kernel: HarnessKernel;
  readonly liveClients: Map<string, Client>;
  readonly clientSql: Map<string, HarnessSql>;
}): Promise<void> {
  const { kernel } = args;
  if (kernel.disposed.value) return;
  kernel.net.dispose();
  for (const live of args.liveClients.values()) await live.close();
  args.liveClients.clear();
  await kernel.servers.drainAll();
  kernel.disposed.value = true;
  kernel.servers.stopAll();
  kernel.roomNode.dispose();
  kernel.teamRules.dispose();
  for (const handle of args.clientSql.values()) await handle.disconnect();
  args.clientSql.clear();
  await kernel.billing?.dispose();
  kernel.notifications.dispose();
  await kernel.serverSql.disconnect();
}

function createClientEnvs(
  kernel: HarnessKernel,
  clientSql: Map<string, HarnessSql>,
  browsers: Map<string, HarnessBrowser>,
  clientNamespace: (id: string) => string
): (id: string) => Promise<ClientEnv> {
  const clientEnvs = new Map<string, ClientEnv>();
  return (id) => {
    const namespace = clientNamespace(id);
    const cached = clientEnvs.get(namespace);
    if (cached !== undefined) return Promise.resolve(cached);
    addHarnessIdpAccounts(kernel.idps, id);
    const built = makeHarnessClientEnv(kernel, { id, clientSql, namespace });
    browsers.set(id, built.browser);
    clientEnvs.set(namespace, built.env);
    return Promise.resolve(built.env);
  };
}

function createHarnessHandle(kernel: HarnessKernel): Harness {
  const { session, net, pubSubBus, serverSql, roomNode, servers, idps } =
    kernel;
  const clientSql = new Map<string, HarnessSql>();
  const browsers = new Map<string, HarnessBrowser>();
  const liveClients = new Map<string, Client>();
  const namespaces = createHarnessClientNamespaces();
  const client = createClientEnvs(
    kernel,
    clientSql,
    browsers,
    namespaces.namespace
  );
  return {
    session,
    clientNamespace: namespaces.namespace,
    composition: kernel.composition,
    server: kernel.primaryEnv,
    clock: session.ports.clock,
    scheduler: session.scheduler.underlying,
    pubSubBus,
    net,
    loadBalancer: kernel.loadBalancer,
    idps,
    billing: kernel.billing,
    notifications: kernel.notifications,
    emulators: kernel.emulators,
    teamRules: kernel.teamRules,
    client,
    browser: browserLookup(browsers),
    ...serverHandles(servers, net),
    async spawnClient(id, env) {
      const existing = liveClients.get(id);
      if (existing !== undefined) return existing;
      const live = createClient(env ?? (await client(id)), {
        subs: kernel.composition.clients,
        loadApp: () => Promise.resolve(kernel.composition.app),
      });
      liveClients.set(id, live);
      return live;
    },
    async dropClient(id) {
      const live = liveClients.get(id);
      if (live === undefined) return;
      liveClients.delete(id);
      try {
        await live.close();
      } catch {}
    },
    clientIds: () => [...liveClients.keys()],
    bumpClientEpoch: namespaces.bump,
    appBuilds: kernel.appBuilds,
    setAccountReadyDelay: (id, delayMs) => {
      kernel.accountReadyDelays.set(id, delayMs);
    },
    hostSyntheticUser: (id) => {
      if (liveClients.has(id))
        throw new Error(`${id}'s app is already running as a person's device`);
      kernel.syntheticUserDevices.add(id);
    },
    damageDeviceData: (id) => {
      kernel.unusableDeviceData.add(id);
    },
    unansweredServerRequests: () => kernel.serverEgress.unanswered(),
    crash: (id) => net.crash(id),
    restart: (id) => net.restart(id),
    partition: (a, b) => net.partition(a, b),
    heal: (a, b) => net.heal(a, b),
    dispose: async () => {
      await disposeHarness({ kernel, liveClients, clientSql });
    },
    roomNode,
    serverSql,
    clientSql: (id) => clientSql.get(id),
    setRoomNamespace: servers.setRoomNamespace,
    setPubSubNamespace: servers.setPubSubNamespace,
  };
}

export async function createHarness(
  session: Session,
  opts: CreateHarnessOptions
): Promise<Harness> {
  const kernel = await bootHarnessKernel(session, opts);
  return createHarnessHandle(kernel);
}
