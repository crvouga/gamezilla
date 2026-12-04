import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { SyncBootDeps } from './boot-deps';
import type { BootRuntime } from './boot-parts';
import {
  createBootRuntime,
  makeNextId,
  resolveAuthForDevice,
  resolveBootDomain,
} from './boot-parts';
import type { HarnessClientDbBundle } from './client';
import type { HarnessAuthStatus } from './client-factory-parts';
import { HARNESS_SERVER_NODE_ID } from './clock-skew';
import { createDurableCrashPointController } from './durable-crash-points';
import type { EdgeFaultController } from './edge-faults';
import { createBoundaryFaultController } from './edge-faults';
import { bindHarnessHttpLoadBalancer } from './http-bridge';
import { abandonKilledClient, fireCrashIfArmed } from './lifecycle';
import type { SyncNetwork } from './network';
import { requiredValue } from './required-value';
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

type ServerNodes = Awaited<ReturnType<typeof openHarnessServerCluster>>;

type ServerBootDeps = {
  readonly runtime: BootRuntime;
  readonly boundaryFaults: EdgeFaultController;
  readonly clientOpts: HarnessClientOpts;
  readonly domain: ReturnType<typeof resolveBootDomain>;
  readonly authByDevice: Map<string, ClientMeta>;
  readonly serverPub: PubSub;
  readonly nextId: CreateId;
};

function openBootServerCluster(deps: ServerBootDeps): Promise<ServerNodes> {
  const { runtime, domain, authByDevice } = deps;
  return openHarnessServerCluster({
    now: () => runtime.nowFor(HARNESS_SERVER_NODE_ID),
    createId: deps.nextId,
    pubsub: deps.serverPub,
    resolveAuth: (clientId) => resolveAuthForDevice(authByDevice, clientId),
    rowImageFanout: deps.clientOpts.rowImageFanout !== false,
    localSchema: domain.localSchema,
    mutationRegistry: domain.mutationRegistry,
    queryRegistry: domain.queryRegistry,
    ...(domain.queryRunners === undefined
      ? {}
      : { queryRunners: domain.queryRunners }),
    faults: deps.boundaryFaults,
    ...(domain.topicMap !== undefined ? { topicMap: domain.topicMap } : {}),
  });
}

function bindKernelHttp(
  kernel: BootedHarnessKernel,
  runtime: BootRuntime,
  boundaryFaults: EdgeFaultController,
  serverNodes: ServerNodes
): () => void {
  return bindHarnessHttpLoadBalancer({
    network: runtime.network,
    balancerId: SERVER_HTTP,
    nodes: serverNodes.map((node) => ({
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

export async function bootHarnessServer(args: {
  readonly infra: HarnessInfra;
  readonly clientOpts: HarnessClientOpts;
}): Promise<BootedHarnessKernel> {
  const { runtime, boundaryFaults } = args.infra;
  const rng = args.infra.deps.rng;
  const domain = resolveBootDomain(args.clientOpts);
  const authByDevice = new Map<string, ClientMeta>();
  const authStatusByDevice = new Map<string, HarnessAuthStatus>();
  const serverPub = runtime.broker.createPubSub(SERVER_PUB);
  const nextId = makeNextId(rng);
  const serverNodes = await openBootServerCluster({
    runtime,
    boundaryFaults,
    clientOpts: args.clientOpts,
    domain,
    authByDevice,
    serverPub,
    nextId,
  });
  const server = requiredValue(
    serverNodes[0],
    'primary harness server node'
  ).server;

  const kernel: BootedHarnessKernel = {
    rng,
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
    authByDevice,
    authStatusByDevice,
    storagePressure: createStoragePressureController(),
    durableCrashPoints:
      createDurableCrashPointController<HarnessClientDbBundle>(),
    frozenClients: new Set(),
    failNextOpenClients: new Set(),
    clientOpts: args.clientOpts,
    domain,
    nowFor: runtime.nowFor,
    faults: boundaryFaults,
    serverPub,
    unbindHttp: () => undefined,
    nextId,
  };

  kernel.durableCrashPoints.onKill((id) => abandonKilledClient(kernel, id));
  kernel.unbindHttp = bindKernelHttp(
    kernel,
    runtime,
    boundaryFaults,
    serverNodes
  );

  return kernel;
}
