import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { Client } from '@libs/app-root-client-ts/create-client';
import { createClient } from '@libs/app-root-client-ts/create-client';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { HarnessBrowser } from './browser';
import { browserLookup } from './browser';
import { makeHarnessClientEnv } from './client-env';
import { createHarnessClientNamespaces } from './client-namespace';
import { clearHarnessClientSql } from './client-sql';
import type { Harness, HarnessKernel } from './create-harness';
import { serverHandles } from './harness-server-handles';
import { addHarnessIdpAccounts } from './idp';
import type { HarnessSql } from './sql-types';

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

function createClientEnvs(args: {
  readonly kernel: HarnessKernel;
  readonly clientSql: Map<string, HarnessSql>;
  readonly browsers: Map<string, HarnessBrowser>;
  readonly foregroundSetters: Map<string, (foreground: boolean) => void>;
  readonly clientNamespace: (id: string) => string;
}): (id: string) => Promise<ClientEnv> {
  const { kernel, clientSql, browsers, foregroundSetters, clientNamespace } =
    args;
  const clientEnvs = new Map<string, ClientEnv>();
  return (id) => {
    const namespace = clientNamespace(id);
    const cached = clientEnvs.get(namespace);
    if (cached !== undefined) return Promise.resolve(cached);
    addHarnessIdpAccounts(kernel.idps, id);
    const built = makeHarnessClientEnv(
      { ...kernel, serverIds: () => kernel.servers.ids() },
      { id, clientSql, namespace }
    );
    browsers.set(id, built.browser);
    foregroundSetters.set(id, built.setForeground);
    clientEnvs.set(namespace, built.env);
    return Promise.resolve(built.env);
  };
}

function liveClientMethods(
  session: Session,
  kernel: HarnessKernel,
  client: (id: string) => Promise<ClientEnv>,
  liveClients: Map<string, Client>
) {
  const logger = createLogger({
    name: 'harness-clients',
    now: () => session.ports.clock.now(),
  });
  return {
    async spawnClient(id: string, env?: ClientEnv): Promise<Client> {
      const existing = liveClients.get(id);
      if (existing !== undefined) return existing;
      const resolvedEnv = env ?? (await client(id));
      const offlineController = createOfflineNetworkController(
        resolvedEnv.kv,
        createLogger({
          name: `harness-${id}:offline-network`,
          now: () => session.ports.clock.now(),
        })
      );
      await offlineController.ready();
      const live = createClient(resolvedEnv, {
        subs: kernel.composition.clients,
        loadApp: () => Promise.resolve(kernel.composition.app),
        offlineController,
      });
      liveClients.set(id, live);
      return live;
    },
    async dropClient(id: string): Promise<void> {
      const live = liveClients.get(id);
      if (live === undefined) return;
      liveClients.delete(id);
      await live.close().catch((error: unknown) => {
        logger.warn('harness client did not close cleanly', {
          id,
          cause: String(error),
        });
      });
    },
    clientIds: () => [...liveClients.keys()],
  };
}

function deviceHooks(kernel: HarnessKernel, liveClients: Map<string, Client>) {
  return {
    setAccountReadyDelay: (id: string, delayMs: number) => {
      kernel.accountReadyDelays.set(id, delayMs);
    },
    hostSyntheticUser: (id: string) => {
      if (liveClients.has(id))
        throw new Error(`${id}'s app is already running as a person's device`);
      kernel.syntheticUserDevices.add(id);
    },
    damageDeviceData: (id: string) => {
      kernel.unusableDeviceData.add(id);
    },
    unansweredServerRequests: () => kernel.serverEgress.unanswered(),
  };
}

function clientControlMethods(args: {
  readonly kernel: HarnessKernel;
  readonly clientSql: Map<string, HarnessSql>;
  readonly foregroundSetters: Map<string, (foreground: boolean) => void>;
  readonly namespaces: ReturnType<typeof createHarnessClientNamespaces>;
  readonly dropClient: (id: string) => Promise<void>;
}) {
  return {
    bumpClientEpoch: args.namespaces.bump,
    async resetClient(id: string): Promise<void> {
      await args.dropClient(id);
      await clearHarnessClientSql(args.clientSql, id);
      args.kernel.unusableDeviceData.delete(id);
      args.foregroundSetters.delete(id);
      args.namespaces.bump(id);
    },
    setClientForeground(id: string, foreground: boolean): void {
      args.foregroundSetters.get(id)?.(foreground);
    },
  };
}

export function createHarnessHandle(kernel: HarnessKernel): Harness {
  const { session, net, pubSubBus, serverSql, roomNode, servers, idps } =
    kernel;
  const clientSql = new Map<string, HarnessSql>();
  const browsers = new Map<string, HarnessBrowser>();
  const foregroundSetters = new Map<string, (foreground: boolean) => void>();
  const liveClients = new Map<string, Client>();
  const namespaces = createHarnessClientNamespaces();
  const client = createClientEnvs({
    kernel,
    clientSql,
    browsers,
    foregroundSetters,
    clientNamespace: namespaces.namespace,
  });
  const liveMethods = liveClientMethods(session, kernel, client, liveClients);
  const controls = clientControlMethods({
    kernel,
    clientSql,
    foregroundSetters,
    namespaces,
    dropClient: liveMethods.dropClient,
  });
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
    ...liveMethods,
    ...controls,
    appBuilds: kernel.appBuilds,
    ...deviceHooks(kernel, liveClients),
    crash: (id) => net.crash(id),
    restart: (id) => net.restart(id),
    partition: (a, b) => net.partition(a, b),
    heal: (a, b) => net.heal(a, b),
    dispose: () => disposeHarness({ kernel, liveClients, clientSql }),
    roomNode,
    serverSql,
    clientSql: (id) => clientSql.get(id),
    setRoomNamespace: servers.setRoomNamespace,
    setPubSubNamespace: servers.setPubSubNamespace,
  };
}
