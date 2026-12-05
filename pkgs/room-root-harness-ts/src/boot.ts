import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import type { System } from '@pkgs/harness-root-shared-ts/define-system';
import type {
  CatalogAction,
  CatalogProperty,
} from '@pkgs/harness-root-shared-ts/effect';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import type { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import type { RoomArgs } from './args';
import { createRoomHarnessRuntime } from './create-room-harness';
import type { RoomHarness } from './harness';
import { invariants, staysInSync } from './observations';
import {
  domainAction,
  LIBRARY_ACTIONS,
  SCRIPTED_ACTIONS,
} from './room-actions';
import type { RoomApp } from './scenario-app';

export const HARNESS_START_MS = 1_700_000_000_000;

export type RoomSystemDef = System<RoomHarness, RoomArgs>;

export function roomVirtual() {
  return virtualTimeRuntime({ startTime: HARNESS_START_MS });
}

export const ROOM_VIRTUAL_RUNTIME = defineRuntime({
  default: true,
  name: 'virtual',
  create: roomVirtual,
});

export function roomEpoch(startTime: number) {
  return defineRuntime({
    name: `virtual@${String(startTime)}`,
    create: () => virtualTimeRuntime({ startTime }),
  });
}

export type BootRoomOpts = {
  readonly topic?: string;
  readonly storage?: InMemoryRoomStorage;
};

export async function bootRoomHarness(
  session: Session,
  app: RoomApp,
  args: RoomArgs,
  opts?: BootRoomOpts
): Promise<RoomHarness> {
  const kit = await createRoomHarnessRuntime({
    session,
    module: app.module,
    mildFaults: args.mildFaults,
    ...(opts?.topic !== undefined ? { topic: opts.topic } : {}),
    ...(opts?.storage !== undefined ? { storage: opts.storage } : {}),
  });
  for (let i = 0; i < args.clientCount; i += 1) {
    await kit.addClient({ id: `c${String(i)}` });
  }
  if (!Reflect.set(session, 'waitForIdle', () => kit.drain())) {
    throw new TypeError('bootRoomHarness: session.waitForIdle is not writable');
  }
  return {
    session,
    app,
    kit,
    clients: kit.clients,
    server: kit.server,
  } satisfies RoomHarness;
}

export function roomLibraryActions(app: RoomApp): CatalogAction<RoomHarness>[] {
  return [domainAction(app), ...LIBRARY_ACTIONS, ...SCRIPTED_ACTIONS];
}

export const ROOM_LIBRARY_PROPERTIES: readonly CatalogProperty<RoomHarness>[] =
  [invariants, staysInSync];

export function roomSystemCatalog(app: RoomApp): {
  readonly runtimes: readonly [typeof ROOM_VIRTUAL_RUNTIME];
  readonly actions: CatalogAction<RoomHarness>[];
  readonly properties: readonly CatalogProperty<RoomHarness>[];
} {
  return {
    runtimes: [ROOM_VIRTUAL_RUNTIME],
    actions: roomLibraryActions(app),
    properties: ROOM_LIBRARY_PROPERTIES,
  };
}
