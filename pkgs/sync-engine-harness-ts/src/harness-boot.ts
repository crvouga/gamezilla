import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SyncBootDeps } from './boot-deps';
import type { BootRuntime } from './boot-parts';
import {
  createBootRuntime,
  makeNextId,
  resolveAuthForDevice,
  resolveBootDomain,
} from './boot-parts';
import type { HarnessAuthStatus } from './client-factory-parts';
import { HARNESS_SERVER_NODE_ID } from './clock-skew';
import { createDurableCrashPointController } from './durable-crash-points';
import type { EdgeFaultController } from './edge-faults';
import { createBoundaryFaultController } from './edge-faults';
import { bindHarnessHttpLoadBalancer } from './http-bridge';
import { abandonKilledClient, fireCrashIfArmed } from './lifecycle';
import type { SyncNetwork } from './network';
import { openHarnessServerCluster } from './server-cluster';
import { createStoragePressureController } from './storage-pressure';
import { SERVER_HTTP, SERVER_PUB } from './traffic';
import type {
  BootedHarnessKernel,
  ClientMeta,
  HarnessClientOpts,
} from './types';

export type HarnessInfra = {
  readonly deps: SyncBootDeps;
  readonly boundaryFaults: EdgeFaultController;
  readonly runtime: BootRuntime;
};

export type InjectedHarnessPorts = {
  readonly deps: SyncBootDeps;
  readonly network: SyncNetwork;
};

export function bootHarnessInfra(args: {
  readonly clientOpts: HarnessClientOpts;
  readonly injected: InjectedHarnessPorts;
}): HarnessInfra {
  const deps = args.injected.deps;
  const boundaryFaults = createBoundaryFaultController();
  const runtime = createBootRuntime({
    deps,
    clientOpts: args.clientOpts,
    boundaryFaults,
    network: args.injected.network,
  });
  return { deps, boundaryFaults, runtime };
}

type BootServerArgs = {
  readonly infra: HarnessInfra;
  readonly clientOpts: HarnessClientOpts;
};

type ServerBootParts = {
  readonly domain: ReturnType<typeof resolveBootDomain>;
  readonly authByDevice: Map<string, ClientMeta>;
  readonly serverPub: ReturnType<BootRuntime['broker']['createPubSub']>;
  readonly nextId: ReturnType<typeof makeNextId>;
};

async function openServerNodes(
  args: BootServerArgs,
  parts: ServerBootParts
): Promise<Awaited<ReturnType<typeof openHarnessServerCluster>>> {
  const { runtime, boundaryFaults } = args.infra;
  const { domain, authByDevice, serverPub, nextId } = parts;
  return openHarnessServerCluster({
    now: () => runtime.nowFor(HARNESS_SERVER_NODE_ID),
    createId: nextId,
    pubsub: serverPub,
    resolveAuth: (clientId) => resolveAuthForDevice(authByDevice, clientId),
    rowImageFanout: args.clientOpts.rowImageFanout !== false,
    localSchema: domain.localSchema,
    mutationRegistry: domain.mutationRegistry,
    queryRegistry: domain.queryRegistry,
    ...(domain.queryRunners === undefined
      ? {}
      : { queryRunners: domain.queryRunners }),
    faults: boundaryFaults,
    ...(domain.topicMap !== undefined ? { topicMap: domain.topicMap } : {}),
  });
}

function bindServerHttp(
  kernel: BootedHarnessKernel,
  args: BootServerArgs
): () => void {
  const { runtime, boundaryFaults } = args.infra;
  return bindHarnessHttpLoadBalancer({
    network: runtime.network,
    balancerId: SERVER_HTTP,
    nodes: kernel.serverNodes.map((node) => ({
      id: node.endpointId,
      handlers: node.server.handlers,
    })),
    faults: boundaryFaults,
    onMutationsAccepted: async (clientNodeId) => {
      await fireCrashIfArmed(
        kernel,
        clientNodeId,
        'afterNextMutationsPostAccepted'
      );
    },
  });
}

function buildServerKernel(
  args: BootServerArgs,
  parts: ServerBootParts,
  serverNodes: Awaited<ReturnType<typeof openServerNodes>>,
  server: BootedHarnessKernel['server']
): BootedHarnessKernel {
  const { runtime, boundaryFaults } = args.infra;
  return {
    rng: args.infra.deps.rng,
    clock: runtime.scheduler.clock,
    clockSkew: runtime.clockSkew,
    scheduler: runtime.scheduler,
    timers: runtime.timers,
    network: runtime.network,
    server,
    serverNodes,
    broker: runtime.broker,
    clients: new Map(),
    metas: new Map(),
    authByDevice: parts.authByDevice,
    authStatusByDevice: new Map<string, HarnessAuthStatus>(),
    storagePressure: createStoragePressureController(),
    durableCrashPoints: createDurableCrashPointController(),
    frozenClients: new Set(),
    failNextOpenClients: new Set(),
    clientOpts: args.clientOpts,
    domain: parts.domain,
    nowFor: runtime.nowFor,
    faults: boundaryFaults,
    serverPub: parts.serverPub,
    unbindHttp: () => undefined,
    nextId: parts.nextId,
  };
}

export async function bootHarnessServer(
  args: BootServerArgs
): Promise<BootedHarnessKernel> {
  const { runtime } = args.infra;
  const rng = args.infra.deps.rng;
  const parts: ServerBootParts = {
    domain: resolveBootDomain(args.clientOpts),
    authByDevice: new Map<string, ClientMeta>(),
    serverPub: runtime.broker.createPubSub(SERVER_PUB),
    nextId: makeNextId(rng),
  };
  const serverNodes = await openServerNodes(args, parts);
  const server = present(serverNodes[0], 'serverNodes[0]').server;
  const kernel = buildServerKernel(args, parts, serverNodes, server);
  kernel.durableCrashPoints.onKill((id) => abandonKilledClient(kernel, id));
  kernel.unbindHttp = bindServerHttp(kernel, args);
  return kernel;
}
