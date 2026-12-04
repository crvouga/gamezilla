import { afterEach, expect, test } from 'bun:test';
import net from 'node:net';
import { type DatabaseLink, startDatabaseLink } from './database-link';

const closers: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

function frame(tag: string, body: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head.write(tag, 0, 'latin1');
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}

const query = (text: string) => frame('Q', Buffer.from(`${text}\0`));
const terminate = () => frame('X', Buffer.alloc(0));
const readyForQuery = (status: 'I' | 'T') => frame('Z', Buffer.from(status));

function startup(): Buffer {
  const body = Buffer.from('user\0test\0\0');
  const head = Buffer.alloc(8);
  head.writeInt32BE(body.length + 8, 0);
  head.writeInt32BE(196_608, 4);
  return Buffer.concat([head, body]);
}

type FakeSession = {
  status: 'I' | 'T';
  buffer: Buffer;
  started: boolean;
};

function takeStartup(socket: net.Socket, session: FakeSession): boolean {
  if (
    session.buffer.length < 4 ||
    session.buffer.length < session.buffer.readInt32BE(0)
  )
    return false;
  session.buffer = session.buffer.subarray(session.buffer.readInt32BE(0));
  session.started = true;
  socket.write(
    Buffer.concat([frame('R', Buffer.alloc(4)), readyForQuery('I')])
  );
  return true;
}

function takeMessage(
  session: FakeSession
): { readonly tag: string; readonly text: string } | null {
  if (
    session.buffer.length < 5 ||
    session.buffer.length < session.buffer.readInt32BE(1) + 1
  )
    return null;
  const total = session.buffer.readInt32BE(1) + 1;
  const tag = String.fromCharCode(session.buffer[0] ?? 0);
  const text = session.buffer.toString('utf8', 5, total - 1);
  session.buffer = session.buffer.subarray(total);
  return { tag, text };
}

function answerQuery(
  socket: net.Socket,
  session: FakeSession,
  text: string
): void {
  if (text.startsWith('BEGIN')) session.status = 'T';
  if (text.startsWith('COMMIT')) session.status = 'I';
  socket.write(
    Buffer.concat([
      frame('C', Buffer.from('OK\0')),
      readyForQuery(session.status),
    ])
  );
}

function serveBufferedFrames(socket: net.Socket, session: FakeSession): void {
  for (let step = session.buffer.length; step > 0; step--) {
    if (!session.started) {
      if (!takeStartup(socket, session)) return;
      continue;
    }
    const message = takeMessage(session);
    if (message === null) return;
    if (message.tag === 'X') return void socket.end();
    if (message.tag === 'Q') answerQuery(socket, session, message.text);
  }
}

async function fakeDatabase(): Promise<{ readonly url: string }> {
  const open = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    open.add(socket);
    socket.once('close', () => open.delete(socket));
    const session: FakeSession = {
      status: 'I',
      buffer: Buffer.alloc(0),
      started: false,
    };
    socket.on('data', (chunk) => {
      session.buffer = Buffer.concat([session.buffer, chunk]);
      serveBufferedFrames(socket, session);
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );
  closers.push(() => {
    server.close();
    for (const socket of open) socket.destroy();
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('the fake database has no TCP address');
  return { url: `postgres://test@127.0.0.1:${String(address.port)}/app` };
}

async function link(
  overrides: Partial<{
    sessions: number;
    roundTripMs: number;
    waitMs: number;
  }> = {}
): Promise<DatabaseLink> {
  const database = await fakeDatabase();
  const started = await startDatabaseLink({
    upstreamUrl: database.url,
    sessions: overrides.sessions ?? 10,
    roundTripMs: overrides.roundTripMs ?? 0,
    waitMs: overrides.waitMs ?? 5_000,
  });
  closers.push(() => started.stop());
  return started;
}

const UNTIL_WAKEUP_LIMIT = 10_000;

function completeTags(received: Buffer): string[] {
  const found: string[] = [];
  let at = 0;
  for (let attempt = 0; attempt < received.length; attempt++) {
    if (received.length - at < 5) break;
    const total = received.readInt32BE(at + 1) + 1;
    if (received.length - at < total) break;
    found.push(String.fromCharCode(received[at] ?? 0));
    at += total;
  }
  return found;
}

async function connect(started: DatabaseLink) {
  const socket = net.connect(started.port, '127.0.0.1');
  closers.push(() => void socket.destroy());
  let received = Buffer.alloc(0);
  const waiters: Array<() => void> = [];
  socket.on('data', (chunk) => {
    received = Buffer.concat([received, chunk]);
    for (const wake of waiters.splice(0)) wake();
  });
  const tags = (): string[] => completeTags(received);
  const until = async (done: () => boolean) => {
    for (let wakeup = 0; wakeup < UNTIL_WAKEUP_LIMIT && !done(); wakeup++)
      await new Promise<void>((resolve) => waiters.push(resolve));
    if (!done()) throw new Error('the connection did not reach its state');
  };
  const closed = new Promise<void>((resolve) =>
    socket.once('close', () => resolve())
  );
  socket.write(startup());
  await until(() => tags().includes('Z'));
  const rounds = () => tags().filter((tag) => tag === 'Z').length;
  return {
    socket,
    closed,
    async send(text: string): Promise<void> {
      const before = rounds();
      socket.write(query(text));
      await until(() => rounds() > before);
    },
    sendWithoutWaiting: (text: string) => socket.write(query(text)),
    until,
    rounds,
    errorText: () => {
      const at = received.indexOf(0x45);
      return at < 0 ? null : received.toString('utf8', at);
    },
    hangUp: () => socket.write(terminate()),
  };
}

test('every exchange costs the configured round trip', async () => {
  const started = await link({ roundTripMs: 80 });
  const client = await connect(started);
  const sentAt = performance.now();
  await client.send('SELECT 1');
  expect(performance.now() - sentAt).toBeGreaterThanOrEqual(70);
});

test('a connection is billed for its round trips and the statements it sent', async () => {
  const started = await link();
  const client = await connect(started);
  await client.send('SELECT 1');
  await client.send('SELECT 2');
  await client.send('SELECT 3');
  client.hangUp();
  await client.closed;
  const [bill] = started.summary().bills;
  expect(bill?.roundTrips).toBe(3);
  expect(bill?.statements).toEqual(['SELECT 1', 'SELECT 2', 'SELECT 3']);
  expect(bill?.refused).toBe(false);
});

test('a transaction keeps its session until it ends, and the next in line waits for it', async () => {
  const started = await link({ sessions: 1 });
  const first = await connect(started);
  const second = await connect(started);
  await first.send('BEGIN');
  second.sendWithoutWaiting('SELECT 1');
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(second.rounds()).toBe(1);
  await first.send('COMMIT');
  await second.until(() => second.rounds() > 1);
  const bills = started.summary().bills;
  expect(bills[1]?.waitedMs).toBeGreaterThanOrEqual(100);
  expect(started.summary().peakSessions).toBe(1);
  expect(bills[0]?.longestHoldMs).toBeGreaterThanOrEqual(100);
  expect(bills[0]?.longestHoldRoundTrips).toBe(2);
});

test('a connection that waits too long is refused with the pool error', async () => {
  // regression: local-database-had-no-session-pool
  const started = await link({ sessions: 1, waitMs: 150 });
  const holder = await connect(started);
  const waiting = await connect(started);
  await holder.send('BEGIN');
  waiting.sendWithoutWaiting('SELECT 1');
  await waiting.closed;
  expect(waiting.errorText()).toContain(
    'Timed out while waiting for an open slot in the pool.'
  );
  expect(started.summary().refused).toBe(1);
});

test('hanging up never waits for a session', async () => {
  const started = await link({ sessions: 1, waitMs: 5_000 });
  const holder = await connect(started);
  const leaver = await connect(started);
  await holder.send('BEGIN');
  const hungUpAt = performance.now();
  leaver.hangUp();
  await leaver.closed;
  expect(performance.now() - hungUpAt).toBeLessThan(1_000);
});
