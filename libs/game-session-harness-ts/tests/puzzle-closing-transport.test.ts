// @io-wall-ok network
import { expect, test } from 'bun:test';
import { puzzleClosingTransport } from '@libs/game-session-harness-ts/puzzle-closing-transport';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { fakeProductHarness } from './fake-product-harness';

class Socket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static opened: string[] = [];
  readyState = 1;
  constructor(url: string) {
    Socket.opened.push(url);
  }
  close() {
    this.readyState = 3;
  }
}

// regression: puzzle-close-fixture-uses-detached-room
test('a hosted closing connection uses the actual device admission and stack room', async () => {
  const time = createHarnessClock();
  const s = fakeProductHarness({
    session: {
      ports: { http: { kind: 'stack', origin: 'http://stack.test' } },
    },
    actors: new Map([
      [
        'alice',
        {
          sessionToken: () => Promise.resolve('device-session'),
          deviceId: () => Promise.resolve('actual-install'),
        },
      ],
    ]),
    harness: {
      client: () =>
        Promise.resolve({
          ...time,
          random: () => 0,
          createId: () => 'finish-id',
        }),
      roomNode: {
        createTransport: () => {
          throw new Error('detached room');
        },
      },
    },
  });
  const original = globalThis.WebSocket;
  Socket.opened = [];
  Reflect.set(globalThis, 'WebSocket', Socket);
  try {
    const connection = await puzzleClosingTransport(s, 'alice', 'space-id', {
      identity: 'account-id',
      clientId: 'alice-device',
    });
    try {
      await connection.connect();
      await Promise.resolve();
      const [opened] = Socket.opened;
      if (opened === undefined) throw new Error('no connection was opened');
      const url = new URL(opened);
      expect(url.origin + url.pathname).toBe('ws://stack.test/api/room');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        topic: 'space:space-id',
        module: 'space',
        token: 'device-session',
        anonId: 'actual-install',
        clientId: 'alice-device',
      });
    } finally {
      connection.destroy();
    }
  } finally {
    globalThis.WebSocket = original;
  }
});
