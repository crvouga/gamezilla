import { createEffect } from 'solid-js';
import { useSpaceOpenRoomsRegistry } from './space-open-rooms-store';
import type { SpaceRoomUiState } from './use-space-room';
import { useSpaceRoom } from './use-space-room';

export function SpaceOpenRoomSlot(props: {
  readonly spaceId: string;
  readonly admitted: boolean;
}): null {
  const setEntry = useSpaceOpenRoomsRegistry();
  const state: SpaceRoomUiState = useSpaceRoom(() => props.spaceId);

  createEffect(
    () => ({
      spaceId: props.spaceId,
      room: state.room,
      admitted: props.admitted,
      clientId: state.clientId,
    }),
    (now) => {
      const room = now.room;
      setEntry(
        now.spaceId,
        room === null
          ? null
          : {
              room,
              admitted: now.admitted,
              clientId: now.clientId,
              isCurrent: () => state.roomIsCurrent(room),
            }
      );
      return () => setEntry(now.spaceId, null);
    }
  );

  return null;
}
