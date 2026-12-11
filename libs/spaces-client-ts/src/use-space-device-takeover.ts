import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { SpaceOpenRoomEntry } from './space-open-rooms-store';

type Room = Pick<
  SpaceOpenRoomEntry['room'],
  'dispatch' | 'subscribeCommandResult'
>;

export function useSpaceDeviceTakeover(room: Accessor<Room | null>) {
  const [pending, setPending] = createSignal<string | null>(null);
  const [failed, setFailed] = createSignal(false);
  createEffect(room, (current) => {
    setPending(null);
    setFailed(false);
    return current?.subscribeCommandResult((result) => {
      if (result.commandId !== pending()) return;
      setPending(null);
      setFailed(!result.ok);
    });
  });
  return {
    pending: () => pending() !== null,
    failed,
    take: (payload: RoomCommandPayload) => {
      if (pending() !== null) return;
      setFailed(false);
      const id = room()?.dispatch(payload) ?? null;
      setPending(id);
      setFailed(id === null);
    },
  };
}
