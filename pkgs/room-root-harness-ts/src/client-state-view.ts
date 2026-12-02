import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { RoomKernel } from './clients';
import type { RoomHarnessClient } from './handles';
import { isRoomError } from './room-state-guard';
import type { RoomHarnessClientSlot } from './wait-for-idle';
import { clientDomainHash } from './wait-for-idle';

function asRoomError(v: unknown): RoomError | null {
  return isRoomError(v) ? v : null;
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

export function buildClientStateView<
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
