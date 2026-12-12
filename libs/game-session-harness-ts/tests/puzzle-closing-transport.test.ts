// @io-wall-ok network
import { expect, test } from 'bun:test';
import { puzzleClosingTransport } from '@libs/game-session-harness-ts/puzzle-closing-transport';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { fakeProductHarness } from './fake-product-harness';

class Socket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static opened = Promise.withResolvers<string>();
  readyState = 1;
  constructor(url: string) {
    Socket.opened.resolve(url);
  }
  close() {
    this.readyState = 3;
  }
}

function hostedHarness(requests: Request[]) {
  const time = createHarnessClock();
  return fakeProductHarness({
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
          server: (url: string, init: RequestInit) => {
            requests.push(new Request(url, init));
            return Promise.resolve(Response.json({ ticket: 'room-ticket' }));
          },
        }),
      roomNode: {
        createTransport: () => {
          throw new Error('detached room');
        },
      },
    },
  });
}

// regression: puzzle-close-fixture-uses-detached-room
test('a hosted closing connection uses the actual device admission and stack room', async () => {
  const requests: Request[] = [];
  const original = globalThis.WebSocket;
  Socket.opened = Promise.withResolvers<string>();
  Reflect.set(globalThis, 'WebSocket', Socket);
  try {
    const connection = await puzzleClosingTransport(
      hostedHarness(requests),
      'alice',
      'space-id',
      {
        identity: 'account-id',
        clientId: 'alice-device',
      }
    );
    try {
      await connection.connect();
      const url = new URL(await Socket.opened.promise);
      const [request] = requests;
      if (request === undefined) throw new Error('no ticket request was sent');
      expect(request.method).toBe('POST');
      expect(request.url).toBe('http://stack.test/api/room/ticket');
      expect(request.headers.get('Authorization')).toBe(
        'Bearer device-session'
      );
      expect(request.headers.get('x-anon-id')).toBe('actual-install');
      expect(await request.json()).toEqual({ topic: 'space:space-id' });
      expect(url.origin + url.pathname).toBe('ws://stack.test/api/room');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        topic: 'space:space-id',
        module: 'space',
        ticket: 'room-ticket',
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
