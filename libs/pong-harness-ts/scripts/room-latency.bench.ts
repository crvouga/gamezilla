// @io-wall-ok clock platform
import { simulationRoomFixture } from '@libs/game-session-harness-ts/simulation-room-fixture';
import {
  RequestSimulationSnapshot,
  type SimulationSnapshotPayload,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { pongGameShared } from '@libs/pong-shared-ts/pong-game';
import type { Message } from '@pkgs/message-shared-ts/message';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';

const WINDOW_MS = Number(process.env['ROOM_LATENCY_WINDOW_MS'] ?? 3000);
const LATENCIES = (process.env['ROOM_LATENCY_STORAGE_MS'] ?? '0,5,20,60')
  .split(',')
  .map(Number);
const INPUT_HZ = 30;

const clock = { now: () => performance.now() };
const timers = {
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (h: unknown) =>
    clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
  clearInterval: (h: unknown) =>
    clearInterval(h as ReturnType<typeof setInterval>),
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function slowStorage(inner: RoomStorage, latencyMs: number): RoomStorage {
  const writes = new Set([
    'commitCommand',
    'replaceLiveCheckpoint',
    'putDedupOutcome',
  ]);
  const counts = { writes: 0 };
  const proxy = new Proxy(inner, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== 'function') return value;
      if (key === '__counts') return counts;
      return async (...args: unknown[]) => {
        if (writes.has(String(key))) {
          counts.writes += 1;
          if (latencyMs > 0) await sleep(latencyMs);
        }
        return value.apply(target, args);
      };
    },
  });
  Object.defineProperty(proxy, 'writes', { get: () => counts.writes });
  return proxy;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  );
}

type Peer = {
  latest: SimulationSnapshotPayload | null;
  snapshots: number;
  bytes: number;
  sent: Map<number, number>;
  latencies: number[];
};

async function run(latencyMs: number) {
  const storage = slowStorage(new InMemoryRoomStorage(), latencyMs);
  const sentAt = new Map<string, number>();
  const queueDelays: number[] = [];
  const fixture = simulationRoomFixture(
    {
      game: pongGameShared,
      id: '8a98babc-6347-4b73-93d4-3462182c338f',
      viewers: [],
    },
    clock,
    Math.random
  );
  const module: typeof fixture = {
    ...fixture,
    createRuntime: (ports) => {
      const runtime = fixture.createRuntime!(ports);
      return {
        ...runtime,
        receive: (command, identity, actor) => {
          const at = sentAt.get(command.id);
          if (at !== undefined) queueDelays.push(clock.now() - at);
          return runtime.receive!(command, identity, actor);
        },
      };
    },
  };
  const server = new RoomServer<RoomState, Message, Message, string>({
    topic: 'space:latency',
    module,
    storage,
    clock,
    timers,
    onError: (e) => console.error('room error', e),
    effectHandlers: [{ apply: async () => true }],
  });
  await server.hydrateFromStorage();
  const peers = new Map<string, Peer>();
  const sides: Record<string, string> = { alice: 'white', bob: 'black' };
  for (const id of ['alice', 'bob']) {
    const peer: Peer = {
      latest: null,
      snapshots: 0,
      bytes: 0,
      sent: new Map(),
      latencies: [],
    };
    peers.set(id, peer);
    server.registerConnection(
      `conn-${id}`,
      (frame) => {
        const text = JSON.stringify(frame);
        peer.bytes += text.length;
        const parsed = JSON.parse(text) as {
          kind: string;
          payload?: unknown;
        };
        if (parsed.kind !== 'signal') return;
        const message = parsed.payload as Message;
        if (!SimulationStateChanged.is(message)) return;
        peer.snapshots += 1;
        peer.latest = message.payload;
        const acked = message.payload.acknowledged[sides[id] ?? ''] ?? 0;
        const now = clock.now();
        for (const [seq, at] of peer.sent) {
          if (seq > acked) continue;
          peer.latencies.push(now - at);
          peer.sent.delete(seq);
        }
      },
      { id, clientId: `client-${id}` }
    );
  }
  const send = (id: string, n: number, payload: Message) => {
    sentAt.set(`signal-${id}-${n}`, clock.now());
    return server.handleClientMessage(`conn-${id}`, id, {
      v: WIRE_VERSION,
      kind: 'signal',
      id: `signal-${id}-${n}`,
      ts: clock.now(),
      payload,
    });
  };
  let n = 0;
  for (const id of peers.keys())
    await send(id, n++, RequestSimulationSnapshot({ version: 1 }));
  const ready = clock.now();
  while ([...peers.values()].some((p) => p.latest === null)) {
    if (clock.now() - ready > 5000) throw new Error('no snapshot arrived');
    await sleep(5);
  }
  for (const p of peers.values()) {
    p.snapshots = 0;
    p.bytes = 0;
  }
  queueDelays.length = 0;
  const writesBefore = (storage as unknown as { writes: number }).writes;
  const start = clock.now();
  const cpuStart = process.cpuUsage();
  const sequences = new Map<string, number>();
  const interval = setInterval(() => {
    for (const [id, peer] of peers) {
      const latest = peer.latest;
      if (latest === null || latest.paused) continue;
      const sequence = (sequences.get(id) ?? 0) + 1;
      sequences.set(id, sequence);
      peer.sent.set(sequence, clock.now());
      void send(
        id,
        n++,
        SubmitSimulationInput({
          version: 1,
          epoch: latest.epoch,
          playerId: sides[id] ?? '',
          sequence,
          tick: latest.tick + 3,
          value: { kind: 'target', target: (sequence % 10) / 10 },
        })
      );
    }
  }, 1000 / INPUT_HZ);
  await sleep(WINDOW_MS);
  clearInterval(interval);
  const seconds = (clock.now() - start) / 1000;
  const cpu = process.cpuUsage(cpuStart);
  const cpuMsPerSecond = (cpu.user + cpu.system) / 1000 / seconds;
  const writes =
    (storage as unknown as { writes: number }).writes - writesBefore;
  server.dispose();
  const all = [...peers.values()]
    .flatMap((p) => p.latencies)
    .sort((a, b) => a - b);
  const unacked = [...peers.values()].reduce((s, p) => s + p.sent.size, 0);
  const alice = peers.get('alice');
  return {
    storageWriteMs: latencyMs,
    snapshotsPerSecond: Number(((alice?.snapshots ?? 0) / seconds).toFixed(1)),
    storageWritesPerSecond: Number((writes / seconds).toFixed(1)),
    inputToAckMs: {
      p50: Number(percentile(all, 0.5).toFixed(1)),
      p95: Number(percentile(all, 0.95).toFixed(1)),
      max: Number((all.at(-1) ?? Number.NaN).toFixed(1)),
      acked: all.length,
      unacked,
    },
    downlinkBytesPerSecond: Math.round((alice?.bytes ?? 0) / seconds),
    signalQueueMs: (() => {
      const q = [...queueDelays].sort((a, b) => a - b);
      return { p50: percentile(q, 0.5), p99: percentile(q, 0.99) };
    })(),
    cpuMsPerSecond: Number(cpuMsPerSecond.toFixed(1)),
  };
}

const results = [];
for (const latency of LATENCIES) results.push(await run(latency));
console.table(
  results.map((r) => ({
    'storage write ms': r.storageWriteMs,
    'snapshots/s': r.snapshotsPerSecond,
    'writes/s': r.storageWritesPerSecond,
    'input→ack p50': r.inputToAckMs.p50,
    'input→ack p95': r.inputToAckMs.p95,
    'input→ack max': r.inputToAckMs.max,
    unacked: r.inputToAckMs.unacked,
    'B/s down': r.downlinkBytesPerSecond,
    'signal queue p50': Number(r.signalQueueMs.p50.toFixed(2)),
    'signal queue p99': Number(r.signalQueueMs.p99.toFixed(2)),
    'CPU ms/s': r.cpuMsPerSecond,
  }))
);
process.exit(0);
