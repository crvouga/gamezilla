import {
  ROOM_ACTOR_CLIENT_ID_HEADER,
  ROOM_ACTOR_GRANTS_HEADER,
  ROOM_ACTOR_ID_HEADER,
} from '@libs/app-root-server-ts/room-route';
import type { RoomNamespace } from '@libs/app-root-shared-ts/env';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { Harness } from './create-harness';

export const ROOM_UPGRADE_HEADER = 'x-harness-room-upgrade';

function openRoomTransport(
  harness: Harness,
  topic: string,
  request: Request
): ClientTransport {
  return harness.roomNode.createAdmittedTransport({
    topic,
    identity: request.headers.get(ROOM_ACTOR_ID_HEADER) ?? '',
    clientId:
      request.headers.get(ROOM_ACTOR_CLIENT_ID_HEADER) ??
      harness.server.createId(),
    grants: (request.headers.get(ROOM_ACTOR_GRANTS_HEADER) ?? '')
      .split(',')
      .filter(Boolean),
  });
}

export function localhostRoomBridge(harness: Harness) {
  const pending = new Map<string, ClientTransport>();
  const live = new Set<ClientTransport>();
  const topics = new WeakMap<object, string>();
  const namespace: RoomNamespace = {
    idFromName(topic) {
      const id = {};
      topics.set(id, topic);
      return id;
    },
    get(id) {
      return {
        fetch: (request) => {
          const topic = topics.get(id);
          const ticket = request.headers.get(ROOM_UPGRADE_HEADER);
          if (topic === undefined || ticket === null)
            return Promise.resolve(
              new Response('Room upgrade required', { status: 426 })
            );
          pending.set(ticket, openRoomTransport(harness, topic, request));
          return Promise.resolve(new Response(null, { status: 101 }));
        },
      };
    },
  };
  return {
    namespace,
    take(ticket: string) {
      const transport = pending.get(ticket);
      pending.delete(ticket);
      if (transport !== undefined) live.add(transport);
      return transport;
    },
    close(transport: ClientTransport) {
      transport.destroy();
      live.delete(transport);
    },
    dispose() {
      for (const transport of [...live, ...pending.values()])
        transport.destroy();
      live.clear();
      pending.clear();
    },
  };
}
