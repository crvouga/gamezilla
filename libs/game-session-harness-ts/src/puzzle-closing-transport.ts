import type { ProductHarness } from '@libs/harness-ts/harness';
import { productExtra } from '@libs/harness-ts/harness';
import { apiUrlToRoomWebSocketUrl } from '@libs/spaces-shared-ts/space-room-url';
import { WebSocketRoomTransport } from '@pkgs/room-adapter-web-shared-ts/websocket-transport';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';

/** A connection admitted before the app closes, retained until its finish commits. */
export async function puzzleClosingTransport(
  s: ProductHarness,
  actor: string,
  spaceId: string,
  identity: string
): Promise<ClientTransport> {
  const env = await s.harness.client(actor);
  const http = productExtra(s).http;
  const topic = `space:${spaceId}`;
  if (http.kind === 'in-process')
    return s.harness.roomNode.createTransport({
      topic,
      module: 'space',
      apiUrl: '',
      identity,
      installId: `${actor}-finish`,
      clientId: `${actor}-finish`,
      getSessionToken: () => null,
      clock: env.clock,
      timers: env.timers,
      random: env.random,
    });
  const device = s.actors.get(actor);
  if (device === undefined) throw new Error(`${actor} has no open device`);
  const sessionToken = await device.sessionToken();
  const installId = await device.deviceId();
  if (sessionToken === null || installId === null)
    throw new Error(`${actor} has no admitted device session`);
  return new WebSocketRoomTransport({
    url: apiUrlToRoomWebSocketUrl({
      apiUrl: http.origin,
      topic,
      module: 'space',
      sessionToken,
      installId,
      clientId: `${actor}-finish-${env.createId()}`,
    }),
    clock: env.clock,
    timers: env.timers,
    random: env.random,
    onRoundTrip: () => {},
  });
}
