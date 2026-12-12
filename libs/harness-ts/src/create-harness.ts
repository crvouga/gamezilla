import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { Client } from '@libs/app-root-client-ts/create-client';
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
import type { HarnessBillingProviders, StackBillingTarget } from './billing';
import {
  harnessMembershipBilling,
  openHarnessBillingProviders,
} from './billing';
import type { HarnessBrowser } from './browser';
import { seedCoachAudio } from './coach-fixture';
import type { HarnessComposition, HarnessRoomNode } from './composition';
import { createHarnessHandle } from './create-harness-handle';
import { type HarnessEmulator, harnessEmulators } from './emulators';
import { harnessAuthProvider } from './harness-auth-provider';
import { buildServerEnv } from './harness-server-env';
import type { HarnessIdps } from './idp';
import {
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
  readonly stackBilling?: StackBillingTarget;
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
  bumpClientEpoch(id?: string): void;
  resetClient(id: string): Promise<void>;
  setClientForeground(id: string, foreground: boolean): void;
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

export type HarnessKernel = {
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
  readonly stackBilling?: StackBillingTarget;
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
    ...(args.stackBilling === undefined
      ? {}
      : { stackBilling: args.stackBilling }),
  });
  return { notifications, billing };
}

type KernelServerTierDeps = {
  readonly session: Session;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly shared: SharedServerServices;
  readonly pubSubBus: ReturnType<typeof createInMemoryBus>;
  readonly idps: HarnessIdps;
  readonly net: ReturnType<typeof createHarnessNet>;
  readonly billing: HarnessBillingProviders | null;
  readonly notifications: NotificationGate;
  readonly rooms: Parameters<typeof createHarnessServerNodes>[0]['rooms'];
  readonly serverSql: HarnessSql;
};

function createKernelServerTier(
  opts: CreateHarnessOptions,
  deps: KernelServerTierDeps
): {
  readonly servers: HarnessServerNodes;
  readonly serverEgress: HarnessServerEgress;
  readonly disposed: { value: boolean };
} {
  const disposed = { value: false };
  const serverEgress = createHarnessServerEgress();
  const servers = createHarnessServerNodes({
    clientConfigOwner: opts.clientConfigOwner ?? 'this-server',
    composition: opts.composition,
    rooms: deps.rooms,
    serverSql: deps.serverSql.sqlClient,
    buildEnv: serverEnvBuilder({
      session: deps.session,
      seed: deps.seed,
      timers: deps.timers,
      shared: deps.shared,
      pubSubBus: deps.pubSubBus,
      serverEvents: opts.serverEvents,
      idps: deps.idps,
      net: deps.net,
      billing: deps.billing,
      egress: serverEgress,
      notifications: deps.notifications,
    }),
    disposed: () => disposed.value,
  });
  return { servers, serverEgress, disposed };
}

async function openKernelServices(
  session: Session,
  opts: CreateHarnessOptions,
  deps: {
    readonly seed: bigint;
    readonly timers: Timers;
    readonly appleKeys: Awaited<ReturnType<typeof harnessAppleClientKeys>>;
    readonly toApi: Parameters<typeof openKernelNotifiers>[0]['toApi'];
  }
) {
  const serverSql = await openServerSql(session, opts);
  const teamRules = createHarnessTeamRules(session.ports.clock);
  const shared = sharedServerServices(opts, {
    serverSql,
    appleKeys: deps.appleKeys,
    clock: session.ports.clock,
    moderation: teamRules.moderation,
  });
  if (!opts.sharedDataStore) await seedCoachAudio(shared.blob);
  const { notifications, billing } = await openKernelNotifiers({
    composition: opts.composition,
    session,
    timers: deps.timers,
    toApi: deps.toApi,
    ...(opts.stackBilling === undefined
      ? {}
      : { stackBilling: opts.stackBilling }),
  });
  const { roomNode, rooms } = createHarnessRooms({
    session,
    composition: opts.composition,
    seed: deps.seed,
    timers: deps.timers,
    serverSql,
    auth: shared.auth,
    secrets: shared.secrets,
    serverRooms: opts.serverRooms,
  });
  return {
    serverSql,
    teamRules,
    shared,
    notifications,
    billing,
    roomNode,
    rooms,
  };
}

function emulatorsOf(
  idps: HarnessIdps,
  services: {
    readonly billing: HarnessBillingProviders | null;
    readonly shared: SharedServerServices;
  }
): () => readonly HarnessEmulator[] {
  return () =>
    harnessEmulators({
      idps,
      billing: services.billing,
      shared: services.shared.emulators,
    });
}

async function bootHarnessKernel(
  session: Session,
  opts: CreateHarnessOptions
): Promise<HarnessKernel> {
  const { composition } = opts;
  const seed = sessionSeed(session);
  const timers = opts.timers ?? session.ports.timers;
  const net = createHarnessNet({
    isPartitioned: (a, b) => session.network.isPartitioned(a, b),
  });
  const pubSubBus = createInMemoryBus();
  const appleKeys = await harnessAppleClientKeys();
  const loadBalancer = createHarnessLoadBalancer({
    net,
    now: () => session.ports.clock.now(),
    listBackends: () => servers.backends(),
  });
  const idps = createHarnessIdps({
    clock: session.ports.clock,
    appleKeys,
    toApi: () => loadBalancer.fetchFrom(HARNESS_APPLE_IDP_ID),
  });
  const services = await openKernelServices(session, opts, {
    seed,
    timers,
    appleKeys,
    toApi: (node) => loadBalancer.fetchFrom(node),
  });
  const { servers, serverEgress, disposed } = createKernelServerTier(opts, {
    session,
    seed,
    timers,
    pubSubBus,
    idps,
    net,
    ...services,
  });
  return {
    session,
    composition,
    idps,
    billing: services.billing,
    notifications: services.notifications,
    emulators: emulatorsOf(idps, services),
    teamRules: services.teamRules,
    seed,
    timers,
    net,
    pubSubBus,
    serverSql: services.serverSql,
    roomNode: services.roomNode,
    servers,
    loadBalancer,
    primaryEnv: await servers.ensureEnv(HARNESS_PRIMARY_SERVER_ID),
    ...createHarnessDeviceState(),
    serverEgress,
    disposed,
  };
}

export async function createHarness(
  session: Session,
  opts: CreateHarnessOptions
): Promise<Harness> {
  const kernel = await bootHarnessKernel(session, opts);
  return createHarnessHandle(kernel);
}
