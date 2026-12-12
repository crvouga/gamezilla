import {
  DEVICE_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { productExtra } from '@libs/harness-ts/harness';
import {
  apiUrlToRoomWebSocketUrl,
  requestRoomTicket,
} from '@libs/spaces-shared-ts/space-room-url';
import { WebSocketRoomTransport } from '@pkgs/room-adapter-web-shared-ts/websocket-transport';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';

export async function puzzleClosingTransport(
  s: ProductHarness,
  actor: string,
  spaceId: string,
  member: { readonly identity: string; readonly clientId: string }
): Promise<ClientTransport> {
  const { identity, clientId } = member;
  const env = await s.harness.client(actor);
  const http = productExtra(s).http;
  const topic = `space:${spaceId}`;
  const device = s.actors.get(actor);
  const sessionToken =
    (device !== undefined ? await device.sessionToken() : null) ??
    env.secureStorage.getValue(SESSION_TOKEN_KEY);
  const installId =
    (device !== undefined ? await device.deviceId() : null) ??
    env.secureStorage.getValue(DEVICE_ID_KEY);
  if (http.kind === 'in-process')
    return s.harness.roomNode.createTransport({
      topic,
      module: 'space',
      apiUrl: '',
      identity,
      installId: installId ?? `${actor}-finish`,
      clientId,
      getSessionToken: () => sessionToken,
      clock: env.clock,
      timers: env.timers,
      random: env.random,
    });
  if (device === undefined) throw new Error(`${actor} has no open device`);
  if (sessionToken === null || installId === null)
    throw new Error(`${actor} has no admitted device session`);
  return new WebSocketRoomTransport({
    url: async () => {
      const apiUrl = http.origin;
      const roomTicket = await requestRoomTicket(env.server, {
        apiUrl,
        topic,
        sessionToken,
        installId,
      });
      return apiUrlToRoomWebSocketUrl({
        apiUrl,
        topic,
        module: 'space',
        roomTicket,
        installId,
        clientId,
      });
    },
    clock: env.clock,
    timers: env.timers,
    random: env.random,
    onRoundTrip: () => {},
  });
}
