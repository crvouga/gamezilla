import { SPACE_ROOM_MODULE_NAME } from '@libs/spaces-shared-ts/space-room-topic';
import {
  useRoomDispatch,
  useRoomSelector,
  useRoomStatus,
} from '@pkgs/room-root-client-ts/room-clients-context';
import type {
  RoomCommandPayload,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { type Accessor, createMemo, untrack } from 'solid-js';
import { useSpaceOpenRooms } from './space-open-rooms-store';
import { useSpaceRoomSessionId } from './space-room-context';

export const SPACE_ROOM_NAME = SPACE_ROOM_MODULE_NAME;

export function useSpaceRoomSelector<R>(
  selector: (state: RoomState) => R
): Accessor<R> {
  return useRoomSelector(SPACE_ROOM_NAME, selector);
}

export function useSpaceRoomDispatch(): (payload: RoomCommandPayload) => void {
  const spaceId = useSpaceRoomSessionId();
  const openRooms = useSpaceOpenRooms();
  const registryDispatch = useRoomDispatch(SPACE_ROOM_NAME);
  return (payload: RoomCommandPayload) => {
    const id = untrack(spaceId);
    if (id !== null && id.length > 0) {
      openRooms.dispatch(id, payload);
      return;
    }
    registryDispatch(payload);
  };
}

export function useSpaceRoomStatus() {
  return useRoomStatus(SPACE_ROOM_NAME);
}

export function useSpaceRoomStatusField<
  K extends keyof ReturnType<ReturnType<typeof useSpaceRoomStatus>>,
>(key: K) {
  const status = useSpaceRoomStatus();
  return createMemo(() => status()[key]);
}
