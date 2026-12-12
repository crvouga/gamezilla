import type { CreateRoomTransport } from '@libs/app-env-client-ts/client-env';
import {
  apiUrlToRoomWebSocketUrl,
  type RoomTicketPost,
  requestRoomTicket,
} from '@libs/spaces-shared-ts/space-room-url';
import { WebSocketRoomTransport } from '@pkgs/room-adapter-web-shared-ts/websocket-transport';
import { roomRoundTrip } from './room-transport-measures';

export function wallSpaceRoomTransport(
  post: RoomTicketPost
): CreateRoomTransport {
  return (args) =>
    new WebSocketRoomTransport({
      clock: args.clock,
      timers: args.timers,
      random: args.random,
      onRoundTrip: roomRoundTrip,
      url: async () => {
        const roomTicket = await requestRoomTicket(post, {
          apiUrl: args.apiUrl,
          topic: args.topic,
          installId: args.installId,
          sessionToken: await args.getSessionToken(),
        });
        return apiUrlToRoomWebSocketUrl({ ...args, roomTicket });
      },
    });
}
