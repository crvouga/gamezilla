// @io-wall-ok random process
import { simulationDeviceCommand } from '@libs/game-session-harness-ts/simulation-device-room';
import { simulationRoomFixture } from '@libs/game-session-harness-ts/simulation-room-fixture';
import {
  RequestSimulationSnapshot,
  SimulationInputRelayed,
  type SimulationSnapshotPayload,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { pongGameShared } from '@libs/pong-shared-ts/pong-game';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { monotonicClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import {
  isMessageEnvelope,
  isPlainRecord,
  type Message,
} from '@pkgs/message-shared-ts/message';
import { processLifecycle } from '@pkgs/os-server-ts/process-lifecycle';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type { RoomRuntime } from '@pkgs/room-root-shared-ts/runtime';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import {
  encodeServerFrame,
  ROOM_WIRE_KIND,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';

const processPorts = processLifecycle();
const WINDOW_MS = Number(processPorts.env['ROOM_LATENCY_WINDOW_MS'] ?? 3000);
const STORAGE_WRITE_MS = (
  processPorts.env['ROOM_LATENCY_STORAGE_MS'] ?? '0,5,20,60'
)
  .split(',')
  .map(Number);
const INPUT_HZ = 30;
const SIDES: Readonly<Record<string, string>> = {
  alice: 'white',
  bob: 'black',
};
const clock = monotonicClock;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => wallTimers.setTimeout(resolve, ms));

class SlowRoomStorage extends InMemoryRoomStorage {
  writes = 0;

  constructor(private readonly writeMs: number) {
    super();
  }

  private async slow(): Promise<void> {
    this.writes += 1;
    if (this.writeMs > 0) await sleep(this.writeMs);
  }

  override async commitCommand(
    ...args: Parameters<InMemoryRoomStorage['commitCommand']>
  ) {
    await this.slow();
    return super.commitCommand(...args);
  }

  override async putDedupOutcome(
    ...args: Parameters<InMemoryRoomStorage['putDedupOutcome']>
  ) {
    await this.slow();
    return super.putDedupOutcome(...args);
  }

  override async replaceLiveCheckpoint(
    ...args: Parameters<InMemoryRoomStorage['replaceLiveCheckpoint']>
  ) {
    await this.slow();
    return super.replaceLiveCheckpoint(...args);
  }
}

type Peer = {
  readonly side: string;
  latest: SimulationSnapshotPayload | null;
  snapshots: number;
  bytes: number;
  readonly sent: Map<number, number>;
  readonly latencies: number[];
  readonly relayed: number[];
};

const issuedAt = new Map<string, number>();

function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[index] ?? Number.NaN;
}

function snapshotOf(frame: unknown): SimulationSnapshotPayload | null {
  if (!isPlainRecord(frame) || frame['kind'] !== ROOM_WIRE_KIND.signal)
    return null;
  const payload = frame['payload'];
  return isMessageEnvelope(payload) && SimulationStateChanged.is(payload)
    ? payload.payload
    : null;
}

function relayOf(frame: unknown) {
  if (!isPlainRecord(frame) || frame['kind'] !== ROOM_WIRE_KIND.signal)
    return null;
  const payload = frame['payload'];
  return isMessageEnvelope(payload) && SimulationInputRelayed.is(payload)
    ? payload.payload
    : null;
}

function observeRelay(peer: Peer, frame: unknown): void {
  const relay = relayOf(frame);
  if (relay === null || relay.playerId === peer.side) return;
  const key = `${relay.playerId}:${relay.sequence}`;
  const at = issuedAt.get(key);
  if (at === undefined) return;
  peer.relayed.push(clock.now() - at);
  issuedAt.delete(key);
}

function receiveFrame(peer: Peer, frame: unknown): void {
  peer.bytes += encodeServerFrame(frame).length;
  observeRelay(peer, frame);
  const snapshot = snapshotOf(frame);
  if (snapshot === null) return;
  peer.snapshots += 1;
  peer.latest = snapshot;
  const acknowledged = snapshot.acknowledged[peer.side] ?? 0;
  const now = clock.now();
  for (const [sequence, at] of peer.sent) {
    if (sequence > acknowledged) continue;
    peer.latencies.push(now - at);
    peer.sent.delete(sequence);
  }
}

function timedModule(queueDelays: number[], sentAt: Map<string, number>) {
  const fixture = simulationRoomFixture(
    {
      game: pongGameShared,
      id: '8a98babc-6347-4b73-93d4-3462182c338f',
      viewers: [],
    },
    clock,
    Math.random
  );
  const create = present(fixture.createRuntime, 'fixture.createRuntime');
  return {
    ...fixture,
    createRuntime: (
      ports: Parameters<typeof create>[0]
    ): RoomRuntime<RoomState, Message, string> => {
      const runtime = create(ports);
      const receive = present(runtime.receive, 'runtime.receive');
      return {
        ...runtime,
        receive: (command, identity, actor) => {
          const at = sentAt.get(command.id);
          if (at !== undefined) queueDelays.push(clock.now() - at);
          return receive(command, identity, actor);
        },
      };
    },
  };
}

function newPeer(side: string): Peer {
  return {
    side,
    latest: null,
    snapshots: 0,
    bytes: 0,
    sent: new Map(),
    latencies: [],
    relayed: [],
  };
}

async function openRoom(writeMs: number) {
  const storage = new SlowRoomStorage(writeMs);
  const queueDelays: number[] = [];
  const sentAt = new Map<string, number>();
  const server = new RoomServer<RoomState, Message, Message, string>({
    topic: 'space:latency',
    module: timedModule(queueDelays, sentAt),
    storage,
    clock,
    timers: wallTimers,
    onError: (error) =>
      processPorts.writeOutput(`room error ${String(error)}\n`),
    effectHandlers: [{ apply: async () => true }],
  });
  await server.hydrateFromStorage();
  const peers = new Map<string, Peer>();
  for (const [id, side] of Object.entries(SIDES)) {
    const peer = newPeer(side);
    peers.set(id, peer);
    server.registerConnection(
      `conn-${id}`,
      (frame) => receiveFrame(peer, frame),
      { id, clientId: `client-${id}` }
    );
  }
  let issued = 0;
  const send = (id: string, payload: Message) => {
    issued += 1;
    const signalId = `signal-${id}-${issued}`;
    sentAt.set(signalId, clock.now());
    return server.handleClientMessage(`conn-${id}`, id, {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.signal,
      id: signalId,
      ts: clock.now(),
      payload: simulationDeviceCommand(
        server.getCommittedState(),
        id,
        `client-${id}`,
        payload
      ),
    });
  };
  return { server, storage, peers, queueDelays, send };
}

type Room = Awaited<ReturnType<typeof openRoom>>;

async function untilEveryPeerSeesACourt(room: Room): Promise<void> {
  for (const id of room.peers.keys())
    await room.send(id, RequestSimulationSnapshot({ version: 1 }));
  for (let attempt = 0; attempt < 1000; attempt++) {
    if ([...room.peers.values()].every((peer) => peer.latest !== null)) return;
    await sleep(5);
  }
  throw new Error('no court arrived');
}

function sendControls(room: Room): () => void {
  const sequences = new Map<string, number>();
  const handle = wallTimers.setInterval(() => {
    for (const [id, peer] of room.peers) {
      const latest = peer.latest;
      if (latest === null || latest.paused) continue;
      const sequence = (sequences.get(id) ?? 0) + 1;
      sequences.set(id, sequence);
      peer.sent.set(sequence, clock.now());
      issuedAt.set(`${peer.side}:${sequence}`, clock.now());
      void room.send(
        id,
        SubmitSimulationInput({
          version: 1,
          epoch: latest.epoch,
          playerId: peer.side,
          sequence,
          tick: latest.tick + 3,
          value: { kind: 'target', target: (sequence % 10) / 10 },
        })
      );
    }
  }, 1000 / INPUT_HZ);
  return () => wallTimers.clearInterval(handle);
}

function report(
  room: Room,
  window: {
    readonly writeMs: number;
    readonly writes: number;
    readonly seconds: number;
    readonly cpuMs: number;
  }
) {
  const alice = present(room.peers.get('alice'), 'alice');
  const latencies = [...room.peers.values()].flatMap((peer) => peer.latencies);
  const relayed = [...room.peers.values()].flatMap((peer) => peer.relayed);
  if (latencies.length === 0 || relayed.length === 0)
    throw new Error('Room benchmark received no acknowledgments or no relays');
  const round = (n: number) => Number(n.toFixed(2));
  return {
    'storage write ms': window.writeMs,
    acknowledgments: latencies.length,
    relays: relayed.length,
    'snapshots/s': round(alice.snapshots / window.seconds),
    'writes/s': round((room.storage.writes - window.writes) / window.seconds),
    'input→ack p50 ms': round(percentile(latencies, 0.5)),
    'input→ack p95 ms': round(percentile(latencies, 0.95)),
    'input→opponent p50 ms': round(percentile(relayed, 0.5)),
    'input→opponent p95 ms': round(percentile(relayed, 0.95)),
    'signal queue p50 ms': round(percentile(room.queueDelays, 0.5)),
    'signal queue p99 ms': round(percentile(room.queueDelays, 0.99)),
    'downlink B/s': Math.round(alice.bytes / window.seconds),
    'CPU ms/s': round(window.cpuMs / window.seconds),
  };
}

async function measureRoom(writeMs: number) {
  const room = await openRoom(writeMs);
  await untilEveryPeerSeesACourt(room);
  for (const peer of room.peers.values()) {
    peer.snapshots = 0;
    peer.bytes = 0;
  }
  room.queueDelays.length = 0;
  issuedAt.clear();
  const writes = room.storage.writes;
  const start = clock.now();
  const cpu = process.cpuUsage();
  const stop = sendControls(room);
  await sleep(WINDOW_MS);
  stop();
  const used = process.cpuUsage(cpu);
  const seconds = (clock.now() - start) / 1000;
  room.server.dispose();
  return report(room, {
    writeMs,
    writes,
    seconds,
    cpuMs: (used.user + used.system) / 1000,
  });
}

const rows = [];
for (const writeMs of STORAGE_WRITE_MS) rows.push(await measureRoom(writeMs));
const table = [
  Object.keys(present(rows[0], 'rows[0]')),
  ...rows.map((row) => Object.values(row).map(String)),
];
const widths = table.reduce<number[]>(
  (max, cells) => cells.map((cell, i) => Math.max(max[i] ?? 0, cell.length)),
  []
);
for (const cells of table)
  processPorts.writeOutput(
    `${cells.map((cell, i) => cell.padStart(widths[i] ?? 0)).join('  ')}\n`
  );
