import { expect, test } from 'bun:test';
import { createOfflineNetworkController } from '@libs/app-root-client-ts/offline-network-controller';
import { createOfflineRoomTransport } from '@libs/app-root-client-ts/offline-network-realtime';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { ClientTransportHandlers } from '@pkgs/room-root-shared-ts/transport';
import { silentOfflineLogger } from './offline-test-logger';

// regression: offline-room-failed-connect-strands-host
test('a room whose first connection fails keeps the adapter that will reconnect it', async () => {
  const controller = createOfflineNetworkController(
    new KvImplInMemory(),
    silentOfflineLogger
  );
  await controller.ready();
  const adapters: ClientTransportHandlers[] = [];
  let destroys = 0;
  let opens = 0;
  const room = createOfflineRoomTransport(controller, () => ({
    isConnected: false,
    connect: () => Promise.reject(new Error('server unreachable')),
    sendJson: () => undefined,
    subscribe: () => () => undefined,
    onHandlers: (next) => {
      adapters.push(next);
      return () => undefined;
    },
    destroy: () => {
      destroys += 1;
    },
  }));
  room.onHandlers({
    onOpen: () => {
      opens += 1;
    },
  });

  await expect(room.connect()).rejects.toThrow('server unreachable');
  expect(destroys).toBe(0);

  adapters[0]?.onOpen?.();
  expect(opens).toBe(1);
});
