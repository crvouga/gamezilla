// @io-wall-ok clock
import type { Message } from '@pkgs/message-shared-ts/message';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import {
  AddOne,
  gameRoomModule,
  TallyChanged,
} from '@pkgs/room-root-harness-ts/game-room';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import {
  canonicalRoomJson,
  hashRoomState,
} from '@pkgs/room-root-shared-ts/hash-room-state';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { FakeTransport } from './fake-transport';
import { MemoryRoomStorage } from './memory-room-storage';
import { CountingClientStorage } from './memory-storage';
import { testPorts } from './ports';

type Result = { usPerOp: number };

async function measure(
  fn: () => Promise<void> | void,
  iters: number,
  warmup: number
): Promise<Result> {
  for (let i = 0; i < warmup; i++) await fn();
  Bun.gc(true);
  const start = Bun.nanoseconds();
  for (let i = 0; i < iters; i++) await fn();
  const ns = Bun.nanoseconds() - start;
  return { usPerOp: ns / iters / 1000 };
}

function fmt(n: number): string {
  return n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
}

async function scenario(
  name: string,
  build: () => Promise<{
    run: () => Promise<void> | void;
    iters: number;
    warmup?: number;
  }>
): Promise<void> {
  const { run, iters, warmup } = await build();
  const result = await measure(run, iters, warmup ?? Math.ceil(iters / 5));
  process.stdout.write(
    `${name.padEnd(58)}${fmt(result.usPerOp).padStart(10)} us/op\n`
  );
}

const ACTOR = { id: 'alice', clientId: 'tab' };
type AnyClient = RoomClient<RoomState, Message, Message, string>;
type AnyServer = RoomServer<RoomState, Message, Message, string>;

async function openClient(opts: {
  connected: boolean;
  module?: typeof gameRoomModule;
}): Promise<{ room: AnyClient; transport: FakeTransport }> {
  const ports = testPorts();
  const transport = new FakeTransport();
  const room = await RoomClient.open<RoomState, Message, Message, string>({
    topic: 'bench',
    module: opts.module ?? gameRoomModule,
    storage: new CountingClientStorage(),
    transport,
    identity: 'alice',
    clock: ports.clock,
    timers: ports.timers,
    createId: ports.createId,
  });
  if (opts.connected) {
    transport.deliver({
      v: WIRE_VERSION,
      kind: 'welcome',
      fromSeq: 0,
      lastSeq: 0,
      entries: [],
    });
  }
  return { room, transport };
}

function tallyEntry(seq: number, person: string, by: number) {
  const actor = { id: person, clientId: person };
  return { seq, event: TallyChanged({ by }), actor, ts: seq };
}

async function loopback(connections: number) {
  const ports = testPorts();
  const storage = new MemoryRoomStorage();
  const server: AnyServer = new RoomServer({
    topic: 'bench',
    module: gameRoomModule,
    storage,
    clock: ports.clock,
  });
  await server.ready;
  const transport = new FakeTransport();
  let pending: Promise<void> = Promise.resolve();
  transport.onSend = (payload) => {
    pending = server.peer('c0', 'alice').receive(payload);
  };
  server.attach({ id: 'c0', send: (f) => transport.deliver(f), actor: ACTOR });
  const sinks: string[] = [];
  for (let i = 1; i < connections; i++) {
    server.attach({
      id: `c${String(i)}`,
      send: (f) => sinks.push(JSON.stringify(f)),
      actor: {
        id: `peer${String(i)}`,
        clientId: `c${String(i)}`,
      },
    });
  }
  const room = await RoomClient.open<RoomState, Message, Message, string>({
    topic: 'bench',
    module: gameRoomModule,
    storage: new CountingClientStorage(),
    transport,
    identity: 'alice',
    clock: ports.clock,
    timers: ports.timers,
    createId: ports.createId,
  });
  await pending;
  return { room, server, transport, flush: () => pending, sinks };
}

function bigState(): RoomState {
  const positions: Record<string, { x: number; y: number }> = {};
  for (let i = 0; i < 40; i++)
    positions[`player-${String(i)}`] = { x: i * 3, y: i * 7 };
  const state: Record<string, unknown> = {
    'cursor/positions': positions,
    'cursor/moves': 1234,
  };
  for (let i = 0; i < 20; i++)
    state[`game/slot-${String(i)}`] = {
      seat: i,
      ready: i % 2 === 0,
      tags: ['a', 'b'],
    };
  return state;
}

await scenario(
  'command offline, queue depth 1..200 (per command)',
  async () => {
    let opened = await openClient({ connected: false });
    let n = 0;
    return {
      iters: 4_000,
      warmup: 400,
      run: async () => {
        if (n === 200) {
          opened.room.close();
          opened = await openClient({ connected: false });
          n = 0;
        }
        opened.room.command(AddOne({}));
        n += 1;
      },
    };
  }
);

await scenario('command → server commit → echo (1 peer)', async () => {
  const lb = await loopback(1);
  return {
    iters: 4_000,
    run: async () => {
      lb.room.command(AddOne({}));
      await lb.flush();
    },
  };
});

await scenario(
  'command → server commit → echo (8 peers, JSON sinks)',
  async () => {
    const lb = await loopback(8);
    return {
      iters: 4_000,
      run: async () => {
        lb.room.command(AddOne({}));
        await lb.flush();
        lb.sinks.length = 0;
      },
    };
  }
);

await scenario('foreign committed frame, 4 pending commands', async () => {
  const { room, transport } = await openClient({ connected: true });
  for (let i = 0; i < 4; i++) room.command(AddOne({}));
  let seq = 0;
  return {
    iters: 8_000,
    run: async () => {
      seq += 1;
      transport.deliver({
        v: WIRE_VERSION,
        kind: 'committed',
        entries: [tallyEntry(seq, 'bob', seq)],
      });
      await room.persistence.flush();
    },
  };
});

await scenario('foreign committed frame after 5k-entry log', async () => {
  const { room, transport } = await openClient({ connected: true });
  const warm: unknown[] = [];
  for (let s = 1; s <= 5_000; s++) warm.push(tallyEntry(s, 'bob', s));
  for (let i = 0; i < 5_000; i += 500) {
    transport.deliver({
      v: WIRE_VERSION,
      kind: 'committed',
      entries: warm.slice(i, i + 500),
    });
  }
  await room.persistence.flush();
  let seq = 5_000;
  return {
    iters: 2_000,
    warmup: 200,
    run: async () => {
      seq += 1;
      transport.deliver({
        v: WIRE_VERSION,
        kind: 'committed',
        entries: [tallyEntry(seq, 'bob', seq)],
      });
      await room.persistence.flush();
    },
  };
});

await scenario('welcome apply, 512 entries', async () => {
  const entries: unknown[] = [];
  for (let s = 1; s <= 512; s++)
    entries.push(tallyEntry(s, `p${String(s % 8)}`, s));
  let opened = await openClient({ connected: false });
  return {
    iters: 300,
    warmup: 30,
    run: async () => {
      opened.transport.deliver({
        v: WIRE_VERSION,
        kind: 'welcome',
        fromSeq: 0,
        lastSeq: 512,
        entries,
      });
      await opened.room.persistence.flush();
      opened.room.close();
      opened = await openClient({ connected: false });
    },
  };
});

await scenario('hashRoomState, 60-key nested state', async () => {
  const state = bigState();
  return { iters: 20_000, run: () => void hashRoomState(state) };
});

await scenario('canonicalRoomJson, 60-key nested state', async () => {
  const state = bigState();
  return { iters: 20_000, run: () => void canonicalRoomJson(state) };
});
