import { clearProductHarnessClientDurable } from '@libs/harness-ts/client-durable';
import type { Harness } from '@libs/harness-ts/create-harness';
import type {
  ProductHarnessLoadBalancerNode,
  ProductHarnessPaletteCommand,
  ProductHarnessSession,
} from '@pkgs/harness-console-shared-ts/ports';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { BestEffortFailures } from './product-harness-best-effort';
import type { createProductHarnessChessCommands } from './product-harness-chess-seed';
import type { ProductHarnessSessionBuildArgs } from './product-harness-session';
import {
  disposeSession,
  type SessionMaps,
  wipeSession,
} from './product-harness-session-teardown';
import {
  deleteProductHarnessSnapshot,
  PRODUCT_HARNESS_STICKY_SNAPSHOT_ID,
  type SnapshotSessionCtx,
} from './product-harness-snapshots';

export function productHarnessClock(
  harness: Harness,
  recordFailure: BestEffortFailures
): ProductHarnessSession['clock'] {
  return {
    now: () => harness.clock.now(),
    advance: (ms: number) => {
      void harness.scheduler.runFor(ms).catch((error: unknown) => {
        recordFailure('clock advance', error);
      });
    },
    reset: (ms: number) => {
      harness.scheduler.reset(ms);
    },
  };
}

export async function exportProductHarnessSqlBytes(
  harness: Harness,
  maps: SessionMaps
): Promise<Readonly<Record<string, Uint8Array>>> {
  const out: Record<string, Uint8Array> = {
    server: await harness.serverSql.exportBytes(),
  };
  for (const id of maps.clients.keys()) {
    const handle = harness.clientSql(id);
    if (handle !== undefined) out[id] = await handle.exportBytes();
  }
  return out;
}

export type SessionApiAttachArgs = {
  readonly args: ProductHarnessSessionBuildArgs;
  readonly maps: SessionMaps;
  readonly commands: ReturnType<typeof createProductHarnessChessCommands>;
  readonly loadBalancer: ProductHarnessLoadBalancerNode;
  readonly sessionRef: { current: ProductHarnessSession | null };
  readonly snapshotCtx: () => SnapshotSessionCtx;
  readonly getSnapshotLoads: () => ProductHarnessPaletteCommand[];
  readonly setSnapshotLoads: (cmds: ProductHarnessPaletteCommand[]) => void;
  readonly markDisposed: () => void;
  readonly unsubRooms: () => void;
  readonly stopAutosave: () => void;
  readonly disposed: () => boolean;
};

export function clearLiveClientDurables(
  harness: Harness,
  clientIds: Iterable<string>
): void {
  for (const id of clientIds) {
    clearProductHarnessClientDurable(harness.clientNamespace(id));
  }
}

export async function deleteStickySnapshot(
  store: ObjectStore,
  recordFailure: BestEffortFailures
): Promise<void> {
  try {
    await deleteProductHarnessSnapshot(
      store,
      PRODUCT_HARNESS_STICKY_SNAPSHOT_ID
    );
  } catch (error) {
    recordFailure('sticky snapshot delete', error);
  }
}

export function sessionSubscriptionMethods(
  maps: SessionMaps
): Pick<ProductHarnessSession, 'subscribe' | 'subscribeDomainWake'> {
  return {
    subscribe(listener) {
      maps.listeners.add(listener);
      return () => {
        maps.listeners.delete(listener);
      };
    },
    subscribeDomainWake(listener) {
      maps.domainWakeListeners.add(listener);
      return () => {
        maps.domainWakeListeners.delete(listener);
      };
    },
  };
}

export function sessionLifecycleMethods(
  api: SessionApiAttachArgs
): Pick<ProductHarnessSession, 'wipe' | 'dispose'> {
  const { args: buildArgs, maps, disposed } = api;
  return {
    async wipe() {
      if (disposed()) return;
      api.stopAutosave();
      const clientIds = [...maps.clients.keys()];
      clearLiveClientDurables(buildArgs.harness, clientIds);
      await deleteStickySnapshot(buildArgs.snapshotStore, maps.recordFailure);
      await wipeSession(buildArgs, maps, api.markDisposed);
    },
    async dispose() {
      if (disposed()) return;
      api.stopAutosave();
      await disposeSession(buildArgs, maps, api.unsubRooms, api.markDisposed);
    },
  };
}
