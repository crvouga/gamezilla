import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useMyDeviceId, useMyId } from '@libs/auth-client-ts/use-current-user';
import { useGetFreshAuthToken } from '@libs/auth-client-ts/use-fresh-auth-token';
import {
  MATCH_ROOM_MODULE,
  matchRoomGame,
  matchRoomModule,
  matchRoomTopic,
} from '@libs/game-matchmaking-shared-ts/match-room';
import { useCreateRoomTransport } from '@libs/spaces-client-ts/room-transport-factory';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import { useKv } from '@pkgs/kv-root-client-ts/solid';
import type { Message } from '@pkgs/message-shared-ts/message';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { createRoomConnectionKey } from '@pkgs/room-root-client-ts/room-connection-key';
import { createRoomSnapshot } from '@pkgs/room-root-client-ts/room-signals';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { useCreateId, useRandom } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createEffect, createSignal } from 'solid-js';

export type MatchRoomClient = RoomClient<RoomState, Message, Message, string>;

type MatchRoomPorts = {
  readonly createTransport: ReturnType<typeof useCreateRoomTransport>;
  readonly getToken: ReturnType<typeof useGetFreshAuthToken>;
  readonly clock: ReturnType<typeof useClock>;
  readonly timers: ReturnType<typeof useTimers>;
  readonly createId: ReturnType<typeof useCreateId>;
  readonly random: ReturnType<typeof useRandom>;
  readonly kv: ReturnType<typeof useKv>;
  readonly setRoom: (room: MatchRoomClient | null) => void;
};

function openMatchRoom(
  [topic, identity, installId, apiUrl]: readonly [
    string,
    string,
    string,
    string,
  ],
  ports: MatchRoomPorts
): () => void {
  const transport = ports.createTransport({
    topic,
    module: MATCH_ROOM_MODULE,
    apiUrl,
    identity,
    installId,
    clientId: ports.createId(),
    getSessionToken: ports.getToken,
    clock: ports.clock,
    timers: ports.timers,
    random: ports.random,
  });
  const keys = keyValueRoomClientKeywords(topic);
  let disposed = false;
  let opened: MatchRoomClient | null = null;
  ports.setRoom(null);
  void RoomClient.open({
    topic,
    module: matchRoomModule,
    transport,
    identity,
    storage: new KeyValueClientRoomStorage(
      ports.kv,
      keys.committed,
      keys.queue
    ),
    clock: ports.clock,
    timers: ports.timers,
    createId: ports.createId,
  }).then((value) => {
    opened = value;
    if (disposed) value.destroy();
    else ports.setRoom(value);
  });
  return () => {
    disposed = true;
    opened?.destroy();
    transport.destroy();
    ports.setRoom(null);
  };
}

export function useMatchRoom(gameId: Accessor<string | undefined>) {
  const config = useConfigService();
  const myId = useMyId();
  const deviceId = useMyDeviceId();
  const [room, setRoom] = createSignal<MatchRoomClient | null>(null);
  const connectionKey = createRoomConnectionKey(() => {
    const id = gameId();
    const identity = myId();
    const installId = deviceId();
    return !id || !identity || !installId
      ? null
      : ([
          matchRoomTopic(id),
          identity,
          installId,
          config.getApiUrl(),
        ] as const);
  });
  const ports: MatchRoomPorts = {
    createTransport: useCreateRoomTransport(),
    getToken: useGetFreshAuthToken(),
    clock: useClock(),
    timers: useTimers(),
    createId: useCreateId(),
    random: useRandom(),
    kv: useKv(),
    setRoom,
  };
  createEffect(connectionKey, (key) =>
    key === null ? undefined : openMatchRoom(key, ports)
  );
  const state = createRoomSnapshot(room);
  return {
    game: () => matchRoomGame(state()),
    room,
    opening: () => connectionKey() !== null && room() === null,
  };
}
