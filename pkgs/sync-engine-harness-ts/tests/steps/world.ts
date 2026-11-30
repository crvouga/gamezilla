import { setWorld, stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { exampleSystem } from '@pkgs/sync-engine-harness-ts/example-app-system';
import { SPACE_MEMBERSHIP_SESSION } from '@pkgs/sync-engine-harness-ts/membership-query';
import type { goesBack } from '@pkgs/sync-engine-harness-ts/reads';
import { addClient } from '@pkgs/sync-engine-harness-ts/regression-actions';
import type { SyncHarness } from '@pkgs/sync-engine-harness-ts/scenario-system';

export type Device = { readonly actor: string; readonly kind: string };

export type SyncWorld = {
  readonly s: Run<SyncHarness>;
  readonly devices: Set<string>;
  readonly spaceOf: Map<string, string>;
  readonly hostOf: Map<string, string>;
  readonly arrivalsMs: Map<string, number[]>;
  readonly offline: OfflineDevices;
  noteWatch: ReturnType<typeof goesBack> | null;
};

export class OfflineDevices {
  private readonly ids = new Set<string>();
  has(device: Device): boolean {
    return this.ids.has(clientId(device));
  }
  set(device: Device, isOffline: boolean): void {
    if (isOffline) this.ids.add(clientId(device));
    else this.ids.delete(clientId(device));
  }
}

export const { Given, When, Then } = stepsFor<SyncWorld>();

export function clientId(device: Device): string {
  return device.kind === 'app'
    ? device.actor
    : `${device.actor}-${device.kind}`;
}

export const app = (actor: string): Device => ({ actor, kind: 'app' });

export async function ensureDevice(
  w: SyncWorld,
  device: Device,
  scopedToSpaces = false
): Promise<string> {
  const id = clientId(device);
  if (!w.devices.has(id)) {
    w.devices.add(id);
    await w.s.apply(addClient, {
      id,
      actorId: device.actor,
      ...(scopedToSpaces ? { sessionQuery: SPACE_MEMBERSHIP_SESSION } : {}),
    });
  }
  return id;
}

export function useSyncWorld(): void {
  setWorld<SyncWorld>({
    create: async () => ({
      s: await exampleSystem.run({ seed: 1, args: { clientCount: 0 } }),
      devices: new Set(),
      spaceOf: new Map(),
      hostOf: new Map(),
      arrivalsMs: new Map(),
      offline: new OfflineDevices(),
      noteWatch: null,
    }),
    dispose: (w) => w.s[Symbol.asyncDispose](),
  });
}
