import { expect, test } from 'bun:test';
import { LoopbackRoomTransport } from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import { MAX_CLIENT_FRAME_BYTES } from '@pkgs/room-root-shared-ts/bounds';

test.each(['room:scheduler', 'room:presence', 'room-service'])(
  'LoopbackRoomTransport rejects reserved identity %p on connect',
  async (identity) => {
    let registered = 0;
    const transport = new LoopbackRoomTransport({
      connectionId: 'conn-reserved',
      identity,
      clientId: 'client-1',
      server: {
        registerConnection: () => {
          registered += 1;
        },
        unregisterConnection: () => undefined,
        handleClientMessage: async () => undefined,
      },
    });
    await expect(transport.connect()).rejects.toThrow(/reserved/i);
    expect(registered).toBe(0);
  }
);

test('LoopbackRoomTransport round-trips JSON on client send and server delivery', async () => {
  const receivedByServer: unknown[] = [];
  const receivedByClient: unknown[] = [];
  const transport = new LoopbackRoomTransport({
    connectionId: 'conn-json',
    identity: 'alice',
    clientId: 'client-1',
    server: {
      registerConnection: () => undefined,
      unregisterConnection: () => undefined,
      handleClientMessage: async (_id, _identity, payload) => {
        receivedByServer.push(payload);
      },
    },
  });
  transport.subscribe((payload) => receivedByClient.push(payload));
  await transport.connect();
  transport.sendJson({
    keep: 1,
    drop: undefined,
    at: new Date('2026-01-02T03:04:05.000Z'),
  });
  transport.deliverToClient({
    ok: true,
    missing: undefined,
  });
  await transport.flush();
  expect(receivedByServer).toEqual([
    { keep: 1, at: '2026-01-02T03:04:05.000Z' },
  ]);
  expect(receivedByClient).toEqual([{ ok: true }]);
  transport.destroy();
});

test('LoopbackRoomTransport closes when a client frame exceeds MAX_CLIENT_FRAME_BYTES', async () => {
  let closed = 0;
  let handled = 0;
  const transport = new LoopbackRoomTransport({
    connectionId: 'conn-oversized',
    identity: 'alice',
    clientId: 'client-1',
    server: {
      registerConnection: () => undefined,
      unregisterConnection: () => undefined,
      handleClientMessage: async () => {
        handled += 1;
      },
    },
  });
  transport.onHandlers({
    onClose: () => {
      closed += 1;
    },
  });
  await transport.connect();
  transport.sendJson({ blob: 'x'.repeat(MAX_CLIENT_FRAME_BYTES + 16) });
  await Promise.resolve();
  expect(handled).toBe(0);
  expect(closed).toBe(1);
  expect(transport.isConnected).toBe(false);
});
