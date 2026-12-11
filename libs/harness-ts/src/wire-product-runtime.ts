import type { HarnessSystemSnapshot } from '@pkgs/harness-console-shared-ts/system-snapshot';
import {
  type ActorBrowserStorage,
  createActorBrowserStorage,
  damageActorBrowserStorage,
} from './actor-browser-storage';
import type { ProductHarness, ProductRuntime } from './harness';
import { productExtra } from './harness';
import { actorEmail } from './identity';
import type { ActorEntry } from './launch-actor';
import { closeActorEntry, launchActor } from './launch-actor';
import { ensureStackIdpAccounts } from './stack-idp-accounts';

export type WireProductRuntimeOptions = {
  readonly snapshot?: HarnessSystemSnapshot;
  readonly onDispose?: () => Promise<void>;
};

type ProductWiring = {
  readonly surface: ProductHarness;
  snapshot: HarnessSystemSnapshot | undefined;
  readonly disposeHooks: (() => Promise<void>)[];
  readonly entries: Map<string, ActorEntry>;
  readonly browserDevices: Map<string, ActorBrowserStorage>;
  readonly damagedBrowserDevices: Set<string>;
  readonly offlineActors: Set<string>;
};

export function wireProductRuntime(
  surface: ProductHarness,
  options?: WireProductRuntimeOptions
): { readonly entries: Map<string, ActorEntry> } {
  const wiring: ProductWiring = {
    surface,
    snapshot: options?.snapshot,
    disposeHooks: options?.onDispose ? [options.onDispose] : [],
    entries: new Map<string, ActorEntry>(),
    browserDevices: new Map<string, ActorBrowserStorage>(),
    damagedBrowserDevices: new Set<string>(),
    offlineActors: new Set<string>(),
  };
  const runtime: ProductRuntime = {
    launchActor: (id, initialPath) =>
      launchProductActor(wiring, id, initialPath),
    restartActor: (id) => restartProductActor(wiring, id),
    damageDeviceData(id) {
      surface.harness.damageDeviceData(id);
      if (wiring.browserDevices.has(id)) wiring.damagedBrowserDevices.add(id);
      return Promise.resolve();
    },
    resetActor: (id) => resetProductActor(wiring, id),
    disposeResources: () => disposeProductResources(wiring),
    configure(next) {
      if (next.snapshot !== undefined) wiring.snapshot = next.snapshot;
      if (next.onDispose !== undefined)
        wiring.disposeHooks.push(next.onDispose);
    },
  };
  surface.runtime = runtime;
  return { entries: wiring.entries };
}

async function launchProductActor(
  wiring: ProductWiring,
  id: string,
  initialPath: string | undefined
) {
  const { surface, entries, browserDevices } = wiring;
  const extra = productExtra(surface);
  let browserStorage = browserDevices.get(id);
  if (extra.ui.kind === 'bun-webview' && browserStorage === undefined) {
    browserStorage = await createActorBrowserStorage(id);
    browserDevices.set(id, browserStorage);
  }
  if (extra.http.kind === 'stack') {
    await ensureStackIdpAccounts({
      idpOrigins: extra.http.idpOrigins,
      actorId: id,
      email: actorEmail(surface, id),
    });
  }
  const entry = await launchActor({
    ui: extra.ui,
    harness: surface.harness,
    id,
    initialPath,
    offlineState: {
      get: () => wiring.offlineActors.has(id),
      set: (offline) => {
        if (offline) wiring.offlineActors.add(id);
        else wiring.offlineActors.delete(id);
      },
    },
    relaunchAfterRestore: async (path) => {
      await surface.runtime.restartActor(id);
      const handle = await surface.runtime.launchActor(id, path);
      surface.actors.set(id, handle);
    },
    ...(browserStorage === undefined ? {} : { browserStorage }),
    ...(wiring.snapshot !== undefined ? { snapshot: wiring.snapshot } : {}),
  });
  entries.set(id, entry);
  return entry.handle;
}

async function restartProductActor(
  wiring: ProductWiring,
  id: string
): Promise<void> {
  const { surface, entries, browserDevices, damagedBrowserDevices } = wiring;
  const existing = entries.get(id);
  const storage = browserDevices.get(id);
  if (existing !== undefined) {
    if (storage !== undefined)
      storage.reopenPath = await existing.handle.currentPath();
    entries.delete(id);
    await closeActorEntry(existing);
  }
  surface.actors.delete(id);
  await surface.harness.dropClient(id);
  if (storage !== undefined && damagedBrowserDevices.delete(id)) {
    await damageActorBrowserStorage(storage);
  }
}

async function resetProductActor(
  wiring: ProductWiring,
  id: string
): Promise<void> {
  const {
    surface,
    entries,
    browserDevices,
    damagedBrowserDevices,
    offlineActors,
  } = wiring;
  const existing = entries.get(id);
  if (existing !== undefined) {
    entries.delete(id);
    await closeActorEntry(existing);
  }
  surface.actors.delete(id);
  await surface.harness.resetClient(id);
  damagedBrowserDevices.delete(id);
  offlineActors.delete(id);
  await browserDevices.get(id)?.cleanup();
  browserDevices.delete(id);
}

async function disposeProductResources(wiring: ProductWiring): Promise<void> {
  const { surface, disposeHooks, entries, browserDevices } = wiring;
  const extra = productExtra(surface);
  const closed = await Promise.allSettled(
    [...entries.values()].map(closeActorEntry)
  );
  entries.clear();
  for (const storage of browserDevices.values()) await storage.cleanup();
  browserDevices.clear();
  if (extra.ui.kind === 'solid-dom') {
    extra.ui.session?.dispose();
  }
  await surface.harness.dispose();
  for (const hook of disposeHooks) {
    await hook();
  }
  const failure = closed.find((result) => result.status === 'rejected');
  if (failure !== undefined) throw failure.reason;
}
