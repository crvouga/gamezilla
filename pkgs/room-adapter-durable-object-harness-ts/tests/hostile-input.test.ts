import { describe, expect, test } from 'bun:test';
import { createDurableObjectAdapter } from '@pkgs/room-adapter-durable-object-server-ts/adapter';
import type { DurableObjectInstanceState } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { MAX_CLIENT_FRAME_BYTES } from '@pkgs/room-root-shared-ts/bounds';
import { MemoryKv } from './memory-kv';

function roomObject(sockets: readonly WebSocket[] = []) {
  const state: DurableObjectInstanceState = {
    storage: new MemoryKv(),
    acceptWebSocket: () => undefined,
    getWebSockets: () => [...sockets],
    blockConcurrencyWhile: (fn) => fn(),
    waitUntil: () => undefined,
  };
  const RoomObject = createDurableObjectAdapter({
    modules: [gameRoomModule],
    clock: { now: () => 1 },
    createId: () => 'generated-id',
    telemetry: () => ({ flushWith: () => undefined }),
  });
  return new RoomObject(state, {});
}

function upgrade(identity: string): Request {
  return new Request('https://room.test/?topic=topic-1&module=game-room', {
    headers: { Upgrade: 'websocket', 'x-actor-id': identity },
  });
}

describe('room Durable Object: hostile input', () => {
  test.each(['room:scheduler', 'room:presence', 'room-service'])(
    'an upgrade claiming the reserved identity %p is refused',
    async (identity) => {
      // regression: room-connection-registers-as-system-identity
      const response = await roomObject().fetch(upgrade(identity));
      expect(response.status).toBe(403);
    }
  );

  test('a frame over the platform message limit closes the socket and is never parsed', async () => {
    // regression: room-oversize-frame-parsed
    const closed: { code: number; reason: string }[] = [];
    const ws = {
      close: (code: number, reason: string) => closed.push({ code, reason }),
      deserializeAttachment: () => ({
        connId: 'conn-alice',
        identityRaw: 'alice',
        clientId: 'client-alice',
        moduleName: gameRoomModule.name,
        topic: 'topic-1',
        traceparent: null,
      }),
      send: () => undefined,
      serializeAttachment: () => undefined,
    } as unknown as WebSocket;
    await roomObject([ws]).webSocketMessage?.(
      ws,
      '"'.padEnd(MAX_CLIENT_FRAME_BYTES + 2, 'x')
    );
    expect(closed).toEqual([{ code: 1009, reason: 'frame too large' }]);
  });
});
