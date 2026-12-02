import { formatCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import type { SyncHarnessRuntime } from './api';
import { crashBrokerImpl, restartBrokerImpl } from './broker-restart';
import type { HarnessClient } from './client';
import { HARNESS_SERVER_NODE_ID } from './clock-skew';
import { HarnessProcessDied } from './harness-process-died';
import type { InvariantViolation } from './invariant-tracker';
import {
  checkClientFrameworkInvariants,
  isClosedDatabaseError,
} from './invariants';
import type { KitFaultApi } from './lifecycle';
import { crashClientImpl, fireCrashIfArmed } from './lifecycle';
import type { NetEffectRegistry } from './net-effect';
import { createHarnessNet } from './net-effect';
import { createHarnessNode } from './node';
import { addClientImpl } from './ops-add-client';
import { isExpectedRestartFault } from './pool-support';
import { restartClientImpl, restartServerImpl } from './restart';
import { unregisterKit } from './scenario-dispose-hook';
import { tamperClientLocalStorage } from './storage-faults';
import type { BootedHarnessKernel } from './types';
import { drainUntilInSyncImpl, recoverAllImpl } from './wait-for-in-sync';

export async function checkClientSeqs(
  clients: ReadonlyMap<string, HarnessClient>,
  seed: bigint,
  now: () => number
): Promise<InvariantViolation | null> {
  for (const c of clients.values()) {
    let seq: InvariantViolation | null;
    try {
      seq = await c.db.transaction((tx) => checkClientFrameworkInvariants(tx));
    } catch (error) {
      if (isClosedDatabaseError(error)) continue;
      if (error instanceof HarnessProcessDied) continue;
      if (error instanceof Error && error.name === 'SqliteStorageFullError') {
        continue;
      }
      throw error;
    }
    if (seq !== null) {
      return {
        ...seq,
        detail: `seed=${seed.toString(16)} now=${now()} ${seq.detail}`,
      };
    }
  }
  return null;
}

function restoreNonRevokedAuth(k: BootedHarnessKernel): void {
  for (const meta of k.metas.values()) {
    if (k.authStatusByDevice.get(meta.deviceId) === 'revoked') continue;
    k.authStatusByDevice.set(meta.deviceId, 'valid');
  }
}

export function createArmCrashHook(
  k: BootedHarnessKernel,
  faultApi: KitFaultApi
): (nodeId: string, event: Parameters<KitFaultApi['armCrash']>[1]) => void {
  return (nodeId, event) => {
    faultApi.armCrash(nodeId, event);
    if (event === 'onNextTimerTickWhileSyncUndelivered') {
      k.scheduler.scheduleAfter(0, () => {
        void fireCrashIfArmed(k, nodeId, event);
      });
    }
  };
}

function bindNodeAndNet(args: {
  readonly k: BootedHarnessKernel;
  readonly netEffects: NetEffectRegistry;
  readonly armCrashHook: ReturnType<typeof createArmCrashHook>;
  readonly crashServer: () => Promise<void>;
}): Pick<SyncHarnessRuntime, 'net' | 'node'> {
  const { k, netEffects, armCrashHook, crashServer } = args;
  const { clients, network } = k;
  return {
    net: (nodeId, traffic = 'all') =>
      createHarnessNet({
        network,
        nodeId,
        traffic,
        registry: netEffects,
        onHoldReleased: (id) => {
          clients.get(id)?.engine.wakeUploads();
        },
      }),
    node: (id) =>
      createHarnessNode(k, id, {
        crashClient: (cid) => crashClientImpl(k, cid, { keepDb: true }),
        restartClient: (cid, opts) => restartClientImpl(k, cid, opts),
        crashServer,
        restartServer: (opts) => restartServerImpl(k, opts),
        armCrashHook,
      }),
  };
}

function clearEdgeFaults(faultApi: KitFaultApi): void {
  faultApi.clearCrashArms();
  faultApi.clearHttpFaults();
  faultApi.clearPublishFault();
  faultApi.clearPubsubFaults();
}

function clearFaultArms(k: BootedHarnessKernel, faultApi: KitFaultApi): void {
  clearEdgeFaults(faultApi);
  k.storagePressure.clear();
}

function isExpectedHealFault(error: unknown): boolean {
  return error instanceof HarnessProcessDied || isExpectedRestartFault(error);
}

async function healInfraForSettle(k: BootedHarnessKernel): Promise<void> {
  const fromAllocator = k.server.checkpointHighWater();
  const fromClock = BigInt(
    formatCheckpoint(k.nowFor(HARNESS_SERVER_NODE_ID), 999_999)
  );
  const checkpointFloor = fromAllocator > fromClock ? fromAllocator : fromClock;
  k.clockSkew.set(HARNESS_SERVER_NODE_ID, 0);
  for (const id of k.clients.keys()) {
    k.clockSkew.set(id, 0);
  }
  try {
    await restartServerImpl(k, {
      preserveDb: true,
      checkpointFloor,
    });
  } catch (error) {
    if (!isExpectedHealFault(error)) throw error;
  }
  restoreNonRevokedAuth(k);
}

function createKitDispose(args: {
  readonly k: BootedHarnessKernel;
  readonly kitRef: { current: SyncHarnessRuntime | null };
  readonly markDisposed: () => boolean;
}): () => Promise<void> {
  const { k, kitRef, markDisposed } = args;
  return async () => {
    if (markDisposed()) return;
    const kit = kitRef.current;
    if (kit !== null) unregisterKit(kit);
    const closedRaw = new Set<HarnessClient['dbBundle']['raw']>();
    for (const c of [...k.clients.values()]) {
      const raw = c.dbBundle.raw;
      await c.dispose({ keepDb: closedRaw.has(raw) });
      closedRaw.add(raw);
    }
    k.clients.clear();
    k.unbindHttp();
    k.broker.dispose();
    await k.server.dispose();
  };
}

function bindKitStorageMethods(
  k: BootedHarnessKernel
): Pick<
  SyncHarnessRuntime,
  | 'tamperLocalStorage'
  | 'armStoragePressure'
  | 'clearStoragePressure'
  | 'armFailNextOpen'
  | 'clearFailNextOpen'
> {
  return {
    tamperLocalStorage: (clientId, tamper) =>
      tamperClientLocalStorage(k, clientId, tamper),
    armStoragePressure: (clientId, kind, afterStatements) => {
      k.storagePressure.arm(clientId, kind, afterStatements);
    },
    clearStoragePressure: (clientId) => {
      k.storagePressure.clear(clientId);
    },
    armFailNextOpen: (clientId) => {
      k.failNextOpenClients.add(clientId);
    },
    clearFailNextOpen: (clientId) => {
      if (clientId === undefined) {
        k.failNextOpenClients.clear();
        return;
      }
      k.failNextOpenClients.delete(clientId);
    },
  };
}

function bindKitRecoveryMethods(args: {
  readonly k: BootedHarnessKernel;
  readonly netEffects: NetEffectRegistry;
  readonly faultApi: KitFaultApi;
}): Pick<
  SyncHarnessRuntime,
  'checkInvariants' | 'recoverAll' | 'drainUntilInSync'
> {
  const { k, netEffects, faultApi } = args;
  const { clients, scheduler, network, rng, domain } = k;
  return {
    checkInvariants: () =>
      checkClientSeqs(clients, rng.seed, () => k.clock.now()),
    recoverAll: () =>
      recoverAllImpl({
        network,
        clients,
        netEffects,
        clearEdgeFaults: () => clearFaultArms(k, faultApi),
        restoreInfra: () => healInfraForSettle(k),
      }),
    drainUntilInSync: () =>
      drainUntilInSyncImpl({
        scheduler,
        clients,
        server: k.server,
        seed: rng.seed,
        domain,
        now: () => k.clock.now(),
      }),
  };
}

export function bindKitMethods(args: {
  readonly k: BootedHarnessKernel;
  readonly netEffects: NetEffectRegistry;
  readonly armCrashHook: ReturnType<typeof createArmCrashHook>;
  readonly crashServer: () => Promise<void>;
  readonly faultApi: KitFaultApi;
  readonly kitRef: { current: SyncHarnessRuntime | null };
  readonly markDisposed: () => boolean;
}): Omit<SyncHarnessRuntime, typeof Symbol.asyncDispose> & {
  [Symbol.asyncDispose](): Promise<void>;
} {
  const { k, netEffects, armCrashHook, crashServer, faultApi } = args;
  const { clients, scheduler, network, rng } = k;
  const { net, node } = bindNodeAndNet({
    k,
    netEffects,
    armCrashHook,
    crashServer,
  });
  const dispose = createKitDispose(args);

  return {
    seed: rng.seed,
    clock: k.clock,
    rng,
    scheduler,
    network,
    get server() {
      return k.server;
    },
    clients,
    nextId: k.nextId,
    addClient: (clientArgs) => addClientImpl(k, clientArgs),
    net,
    node,
    isSchedulerQuiescent: () => scheduler.pendingTaskCount() === 0,
    pendingEventCount: () => scheduler.pendingTaskCount(),
    ...bindKitRecoveryMethods({ k, netEffects, faultApi }),
    ...bindKitStorageMethods(k),
    brokerCrash: () => {
      crashBrokerImpl(k);
    },
    brokerRestart: () => restartBrokerImpl(k),
    clearEdgeFaults: () => clearFaultArms(k, faultApi),
    dispose,
    async [Symbol.asyncDispose]() {
      await dispose();
    },
  };
}
