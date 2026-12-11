import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useMyDeviceId, useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  useFreshAuthToken,
  useGetFreshAuthToken,
} from '@libs/auth-client-ts/use-fresh-auth-token';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  type SpaceClientPlace,
  spacePresenceClientId,
} from '@libs/spaces-device-shared-ts/space-presence-client-id';
import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-device-shared-ts/space-room-connection-bootstrap';
import { createLiveRead } from '@pkgs/async-root-client-ts/live-read';
import { useKv } from '@pkgs/kv-root-client-ts/solid';
import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { createRoomSnapshot } from '@pkgs/room-root-client-ts/room-signals';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createMemo } from 'solid-js';
import { useSpaceOpenRooms } from './space-open-rooms-store';
import { useRoomQueryRefresh } from './use-room-query-refresh';
import { useRoomResumeLiveness } from './use-room-resume-liveness';
import { useSpaceCan } from './use-space-can';
import { useSpaceRoomConnection } from './use-space-room-connection';

type SpaceRoom = RoomClient<RoomState, RoomCommandPayload, RoomEvent, string>;

export type SpaceRoomUiState = {
  readonly room: SpaceRoom | null;
  readonly transport: ClientTransport | null;
  readonly isSynced: boolean;
  readonly roomActive: boolean;
  readonly clientId: string;
  readonly roomIsCurrent: (room: SpaceRoom) => boolean;
};

function resolveId(spaceId: string | Accessor<string>): string {
  return typeof spaceId === 'string' ? spaceId : spaceId();
}

function useSpaceRoomIdentity(
  spaceId: string | Accessor<string>,
  hostsSpace: Accessor<boolean>
) {
  const deviceId = useMyDeviceId();
  const memberId = useMyId();
  const createId = useCreateId();
  const rooms = useSpaceOpenRooms();
  const identity = createLiveRead(
    () => {
      const id = resolveId(spaceId);
      const device = deviceId();
      return id.length > 0 && device.length > 0 ? { id, device } : undefined;
    },
    ({ id, device }) => rooms.clientId(id, device, createId)
  );
  const sessionId = createMemo(() =>
    identity.loading() ? '' : (identity.shown() ?? '')
  );

  const bootstrap = createMemo((): SpaceRoomConnectionBootstrap | null => {
    const id = resolveId(spaceId);
    const device = deviceId();
    const member = memberId();
    const client = sessionId();
    if (
      id.length === 0 ||
      device.length === 0 ||
      member.length === 0 ||
      client.length === 0
    ) {
      return null;
    }
    return {
      spaceId: id,
      myId: member,
      hostsSpace: hostsSpace(),
      installId: device,
      clientId: client,
    };
  });
  const place = (): SpaceClientPlace => {
    if (rooms.viewingIds().has(resolveId(spaceId))) return 'viewing';
    return hostsSpace() ? 'hosting-from-lobby' : 'lobby';
  };
  const clientId = createMemo(() =>
    sessionId() ? spacePresenceClientId(sessionId(), place()) : ''
  );
  return { clientId, bootstrap };
}

export function useSpaceRoom(
  spaceId: string | Accessor<string>
): SpaceRoomUiState {
  const hostsSpace = useSpaceCan(
    () => resolveId(spaceId),
    PERMISSION.spacesSelectGame
  );
  const configService = useConfigService();
  const kv = useKv();
  const sessionToken = useFreshAuthToken();
  const getFreshToken = useGetFreshAuthToken();
  const { clientId, bootstrap } = useSpaceRoomIdentity(spaceId, hostsSpace);

  const { room, transport, connectedClientId, roomIsCurrent } =
    useSpaceRoomConnection({
      bootstrap,
      clientId,
      configService,
      kv,
      sessionToken,
      getFreshToken,
    });
  useRoomResumeLiveness(transport);
  useRoomQueryRefresh(transport);
  const snapshot = createRoomSnapshot(room);
  const isSynced = createMemo(() => RoomMetaAttr.isSynced.from(snapshot()));
  return {
    get room() {
      return room();
    },
    get transport() {
      return transport();
    },
    get roomActive() {
      return room() !== null;
    },
    get isSynced() {
      return isSynced();
    },
    get clientId() {
      return connectedClientId();
    },
    roomIsCurrent,
  };
}
