import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Scheduler as VirtualScheduler } from '@pkgs/harness-root-shared-ts/scheduler';
import { InMemoryClientStorage } from '@pkgs/room-adapter-memory-shared-ts/client-storage';
import type { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { scheduledDispatchSink } from './command-views';
import type { RoomEdgeFaultController } from './edge-faults';
import type { RoomHarnessClient, RoomHarnessNode } from './handles';
import { HarnessLoopbackRoomTransport } from './loopback-transport';
import type { HarnessRoomNetwork } from './network';
import { isRoomError } from './room-state-guard';
import type { SerialQueue } from './serial-queue';
import type { RoomHarnessClientSlot } from './wait-for-idle';
import { clientDomainHash, drainRoomHarness } from './wait-for-idle';

export type RoomKernel<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = {
  readonly seed: bigint;
  readonly topic: string;
  readonly module: RoomModule<S, C, E, string>;
  readonly clock: Clock;
  readonly scheduler: VirtualScheduler;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly rng: SeededRng;
  readonly storage: InMemoryRoomStorage;
  server: RoomServer<S, C, E, string>;
  readonly network: HarnessRoomNetwork;
  readonly serverQueue: SerialQueue;
  readonly slots: Map<string, RoomHarnessClientSlot<S, C, E>>;
  readonly handles: Map<string, RoomHarnessClient<S, C, E>>;
  readonly boundary: RoomEdgeFaultController;
  serverCrashed: boolean;
  scheduleDispose: () => void;
  bindScheduleInject: (server: RoomServer<S, C, E, string>) => void;
  onBoundaryCrash?: (clientKey: string) => void;
};

function asRoomError(v: unknown): RoomError | null {
  return isRoomError(v) ? v : null;
}

function drainKernel<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>): Promise<void> {
  return drainRoomHarness({
    seed: k.seed,
    now: () => k.clock.now(),
    network: k.network,
    scheduler: k.scheduler,
    serverQueue: k.serverQueue,
    clients: k.slots,
  });
}

function unregisterActorPeers<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): void {
  for (const id of k.server.connectionIdsForActor(
    slot.identity,
    slot.clientId
  )) {
    k.server.unregisterConnection(id);
  }
}

export async function attachClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>,
  opts?: { readonly wipeStorage?: boolean }
): Promise<void> {
  if (slot.room !== null) return;
  if (opts?.wipeStorage === true) {
    slot.clientStorage = new InMemoryClientStorage();
  }
  slot.crashed = false;
  const connectionId = `conn-${slot.key}-${k.createId()}`;
  slot.connectionId = connectionId;
  const transport = connectSlotTransport(k, slot, connectionId);
  const { room, dispose } = await openSlotRoom(k, slot, transport);
  slot.transport = transport;
  slot.room = room;
  slot.scheduleDispose = dispose;
  await drainKernel(k);
}

function connectSlotTransport<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>,
  connectionId: string
): HarnessLoopbackRoomTransport<S, C, E> {
  const transport = new HarnessLoopbackRoomTransport<S, C, E>({
    getServer: () => k.server,
    connectionId,
    identity: slot.identity,
    clientKey: slot.key,
    network: k.network,
    serverQueue: k.serverQueue,
    boundary: k.boundary,
    onBoundaryCrash: (key) => {
      k.onBoundaryCrash?.(key);
    },
  });
  k.network.registerClient(slot.key, (payload) => {
    transport.deliverToClientNow(payload);
  });
  unregisterActorPeers(k, slot);
  k.server.registerConnection(
    connectionId,
    (msg) => {
      transport.enqueueFromServer(msg);
    },
    { id: slot.identity, clientId: slot.clientId }
  );
  return transport;
}

async function openSlotRoom<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>,
  transport: HarnessLoopbackRoomTransport<S, C, E>
): Promise<{
  readonly room: RoomClient<S, C, E, string>;
  readonly dispose: () => void;
}> {
  const clientSchedule = createTimerScheduleStack({
    clock: k.clock,
    timers: k.timers,
    createId: k.createId,
    topic: k.topic,
  });
  const room = await RoomClient.open<S, C, E, string>({
    topic: k.topic,
    module: k.module,
    storage: slot.clientStorage,
    transport,
    identity: slot.identity,
    clock: k.clock,
    timers: k.timers,
    createId: k.createId,
    effectHandlers: [clientSchedule.handler],
  });
  const sink = scheduledDispatchSink(room);
  clientSchedule.bindInject((cmd) => {
    sink.dispatch(cmd.payload);
  });
  return { room, dispose: clientSchedule.dispose };
}

export async function softDisconnectClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  const transport = slot.transport;
  if (transport === null || slot.room === null) return;
  const connectionId = slot.connectionId;
  transport.softDisconnect();
  if (connectionId.length > 0) {
    k.server.unregisterConnection(connectionId);
    slot.connectionId = '';
  }
  slot.room.getSnapshot();
  await drainKernel(k);
}

export async function softReconnectClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  if (slot.crashed) {
    await restartClient(k, slot);
    return;
  }
  if (slot.room === null || slot.transport === null) {
    await attachClient(k, slot);
    return;
  }
  const connectionId = `conn-${slot.key}-${k.createId()}`;
  slot.connectionId = connectionId;
  const transport = slot.transport;
  transport.setConnectionId(connectionId);
  unregisterActorPeers(k, slot);
  k.server.registerConnection(
    connectionId,
    (msg) => {
      transport.enqueueFromServer(msg);
    },
    { id: slot.identity, clientId: slot.clientId }
  );
  transport.softReconnect();
  await drainKernel(k);
}

export async function takeOverClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  if (slot.crashed || slot.room === null || slot.transport === null) {
    await attachClient(k, slot);
    return;
  }
  const transport = slot.transport;
  if (slot.connectionId.length > 0) {
    k.server.unregisterConnection(slot.connectionId);
  }
  unregisterActorPeers(k, slot);
  const connectionId = `conn-${slot.key}-${k.createId()}`;
  slot.connectionId = connectionId;
  transport.setConnectionId(connectionId);
  k.server.registerConnection(
    connectionId,
    (msg) => {
      transport.enqueueFromServer(msg);
    },
    { id: slot.identity, clientId: slot.clientId }
  );
  if (!transport.isConnected) {
    transport.softReconnect();
  } else {
    transport.softDisconnect();
    transport.softReconnect();
  }
  await drainKernel(k);
}

export function crashClientSync<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): void {
  if (slot.crashed && slot.room === null) return;
  const room = slot.room;
  const transport = slot.transport;
  const connectionId = slot.connectionId;
  slot.scheduleDispose?.();
  delete slot.scheduleDispose;
  slot.room = null;
  slot.transport = null;
  slot.connectionId = '';
  slot.crashed = true;
  room?.destroy();
  transport?.destroy();
  k.network.unregisterClient(slot.key);
  if (connectionId.length > 0) {
    k.server.unregisterConnection(connectionId);
  }
}

export async function crashClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  crashClientSync(k, slot);
  await drainKernel(k);
}

export async function restartClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>,
  opts?: { readonly wipeStorage?: boolean }
): Promise<void> {
  if (slot.room !== null) {
    await crashClient(k, slot);
  }
  await attachClient(k, slot, opts);
}

export async function clearClientLocalData<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  const wasConnected = slot.room !== null && !slot.crashed;
  if (slot.room !== null) {
    await crashClient(k, slot);
  }
  slot.clientStorage = new InMemoryClientStorage();
  if (wasConnected || slot.crashed) {
    await attachClient(k, slot);
  }
}

export async function destroyClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, slot: RoomHarnessClientSlot<S, C, E>): Promise<void> {
  const room = slot.room;
  const transport = slot.transport;
  const connectionId = slot.connectionId;
  slot.scheduleDispose?.();
  delete slot.scheduleDispose;
  slot.room = null;
  slot.transport = null;
  slot.crashed = true;
  room?.destroy();
  transport?.destroy();
  k.network.unregisterClient(slot.key);
  if (connectionId.length > 0) {
    k.server.unregisterConnection(connectionId);
  }
  await drainKernel(k);
}

export function rebindLiveConnections<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>): void {
  for (const slot of k.slots.values()) {
    if (slot.transport === null || slot.room === null || slot.crashed) continue;
    if (slot.connectionId.length === 0) continue;
    const transport = slot.transport;
    k.server.registerConnection(
      slot.connectionId,
      (msg) => {
        transport.enqueueFromServer(msg);
      },
      { id: slot.identity, clientId: slot.clientId },
      { silent: true }
    );
  }
}

type ClientStateView<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = Pick<
  RoomHarnessClient<S, C, E>,
  | 'id'
  | 'identity'
  | 'clientId'
  | 'snapshot'
  | 'hash'
  | 'isSynced'
  | 'isConnected'
  | 'isCrashed'
  | 'room'
  | 'lastRejection'
>;

function buildClientStateView<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>
): ClientStateView<S, C, E> {
  return {
    id: slot.key,
    identity: slot.identity,
    clientId: slot.clientId,
    snapshot: () => {
      if (slot.room === null) {
        throw new Error(`snapshot: client ${slot.key} is disconnected`);
      }
      return slot.room.getSnapshot();
    },
    hash: () => {
      if (slot.room === null) {
        throw new Error(`hash: client ${slot.key} is disconnected`);
      }
      return clientDomainHash(k.module, slot.room);
    },
    isSynced: () => {
      if (slot.room === null) return false;
      return RoomMetaAttr.isSynced.from(slot.room.getSnapshot());
    },
    isConnected: () => {
      if (slot.room === null || slot.transport === null) return false;
      return RoomMetaAttr.isConnected.from(slot.room.getSnapshot());
    },
    isCrashed: () => slot.crashed,
    room: () => slot.room,
    lastRejection: () => {
      if (slot.room === null) return null;
      return asRoomError(RoomMetaAttr.lastError.from(slot.room.getSnapshot()));
    },
  };
}

function buildClientWireView<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>
): Pick<
  RoomHarnessClient<S, C, E>,
  'dispatch' | 'disconnect' | 'connect' | 'injectToServer' | 'injectFromServer'
> {
  return {
    dispatch: (payload) => {
      if (slot.room === null) {
        throw new Error(`dispatch: client ${slot.key} is disconnected`);
      }
      slot.room.dispatch(payload);
    },
    disconnect: async () => {
      await softDisconnectClient(k, slot);
    },
    connect: async () => {
      await softReconnectClient(k, slot);
    },
    injectToServer: (raw, opts) => {
      if (slot.transport === null) {
        throw new Error(`injectToServer: client ${slot.key} has no transport`);
      }
      slot.transport.injectToServer(raw, opts);
    },
    injectFromServer: (raw) => {
      if (slot.transport === null) {
        throw new Error(
          `injectFromServer: client ${slot.key} has no transport`
        );
      }
      slot.transport.injectFromServer(raw);
    },
  };
}

export function buildRoomHarnessClient<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  k: RoomKernel<S, C, E>,
  slot: RoomHarnessClientSlot<S, C, E>
): RoomHarnessClient<S, C, E> {
  return {
    ...buildClientStateView(k, slot),
    ...buildClientWireView(k, slot),
  };
}

export function buildRoomHarnessNode<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(k: RoomKernel<S, C, E>, key: string): RoomHarnessNode {
  return {
    now: () => k.clock.now(),
    disconnect: async () => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.disconnect: unknown client ${key}`);
      }
      await softDisconnectClient(k, slot);
    },
    reconnect: async () => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.reconnect: unknown client ${key}`);
      }
      await softReconnectClient(k, slot);
    },
    takeOver: async () => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.takeOver: unknown client ${key}`);
      }
      await takeOverClient(k, slot);
    },
    crash: async () => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.crash: unknown client ${key}`);
      }
      await crashClient(k, slot);
    },
    restart: async (opts) => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.restart: unknown client ${key}`);
      }
      await restartClient(k, slot, opts);
    },
    clearLocalData: async () => {
      const slot = k.slots.get(key);
      if (slot === undefined) {
        throw new Error(`node.clearLocalData: unknown client ${key}`);
      }
      await clearClientLocalData(k, slot);
    },
  };
}
