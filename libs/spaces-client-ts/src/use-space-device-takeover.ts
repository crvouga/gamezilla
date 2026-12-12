import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { SpaceOpenRoomEntry } from './space-open-rooms-store';

type Room = Pick<SpaceOpenRoomEntry['room'], 'command'>;

export function useSpaceDeviceTakeover(room: Accessor<Room | null>) {
  const [pending, setPending] = createSignal<string | null>(null);
  const [failed, setFailed] = createSignal(false);
  createEffect(room, () => {
    setPending(null);
    setFailed(false);
  });
  return {
    pending: () => pending() !== null,
    failed,
    take: (payload: RoomCommandPayload) => {
      if (pending() !== null) return;
      setFailed(false);
      const current = room();
      const receipt = current?.command(payload);
      const id = receipt?.id ?? null;
      setPending(id);
      setFailed(id === null);
      if (receipt && id !== null)
        void receipt.wait().then((result) => {
          if (room() !== current || pending() !== id) return;
          setPending(null);
          setFailed(result.kind !== 'committed');
        });
    },
  };
}
