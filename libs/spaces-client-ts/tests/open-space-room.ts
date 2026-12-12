import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';

function offlineTransport(): ClientTransport {
  return {
    isConnected: false,
    connect: () => {},
    sendJson: () => {},
    subscribe: () => () => {},
    onHandlers: () => () => {},
    destroy: () => {},
  };
}

type SpaceRoom = SpaceOpenRoomEntry['room'];

export async function openSpaceRoom(
  spaceId: string,
  overrides: Partial<SpaceRoom> = {},
  transport: ClientTransport = offlineTransport()
): Promise<SpaceRoom> {
  const time = createHarnessClock();
  const { committed, queue } = keyValueRoomClientKeywords(spaceId);
  let ids = 0;
  const room = await RoomClient.open({
    topic: `space:${spaceId}`,
    module: createSpaceModule(assertRoomModuleName('space'), [], {
      now: time.clock.now,
      random: () => 0,
      authority: false,
    }),
    storage: new KeyValueClientRoomStorage(
      new KvImplInMemory(),
      committed,
      queue
    ),
    transport,
    identity: 'alice',
    ...time,
    createId: () => `stub-${String(++ids)}`,
    onError: () => {},
  });
  return Object.assign(room, overrides);
}

export function watchTestRoom(room: SpaceRoom) {
  const listeners = new Set<() => void>();
  const { watch } = room.state;
  return {
    notify: () => {
      for (const listener of listeners) listener();
    },
    watch(listener: () => void) {
      const stop = watch(listener);
      listeners.add(listener);
      return () => {
        stop();
        listeners.delete(listener);
      };
    },
  };
}
