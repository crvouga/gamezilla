// @io-wall-ok clock environment process

import type { Message } from '@pkgs/message-shared-ts/message';
import { FaultyRoomStorage } from '@pkgs/room-formal-harness-ts/faulty-room-storage';
import { required } from '@pkgs/room-formal-harness-ts/required';
import { AddOne, gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';

const COMMANDS = Number(process.env['ROOM_LATENCY_COMMANDS'] ?? 2000);
const READERS = Number(process.env['ROOM_LATENCY_READERS'] ?? 8);
const HYDRATE_LOG = Number(process.env['ROOM_LATENCY_LOG'] ?? 5000);

function percentile(sorted: readonly number[], p: number): number {
  return required(
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))],
    'sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]'
  );
}

function summarize(label: string, samples: number[]): void {
  const sorted = [...samples].sort((a, b) => a - b);
  const fmt = (n: number) => `${(n * 1000).toFixed(1)}us`;
  process.stdout.write(
    `${label.padEnd(34)} p50 ${fmt(percentile(sorted, 0.5))}  p95 ${fmt(percentile(sorted, 0.95))}  p99 ${fmt(percentile(sorted, 0.99))}  n=${String(sorted.length)}\n`
  );
}

function open(storage: FaultyRoomStorage) {
  return new RoomServer<RoomState, Message, Message, string>({
    topic: 'room:latency',
    module: gameRoomModule,
    storage,
    clock: { now: () => 1_000 },
  });
}

const storage = new FaultyRoomStorage();
const server = open(storage);
await server.hydrateFromStorage();
for (let reader = 0; reader < READERS; reader += 1)
  server.registerConnection(`p${String(reader)}`, () => undefined, {
    id: `p${String(reader)}`,
    clientId: 'c',
  });

const command: number[] = [];
for (let index = HYDRATE_LOG; index > 0; index -= 1) {
  const start = performance.now();
  await server.handleClientMessage('p0', 'p0', {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.command,
    id: `warm${String(index)}`,
    ts: 1,
    payload: AddOne({}),
  });
  if (index <= COMMANDS) command.push(performance.now() - start);
}
summarize(`accepted command, ${String(READERS)} readers`, command);

const welcome: number[] = [];
for (let repeat = 0; repeat < 200; repeat += 1) {
  const start = performance.now();
  await server.handleClientMessage('p1', 'p1', {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.sync,
    fromSeq: 0,
  });
  welcome.push(performance.now() - start);
}
summarize('welcome page (512 entries)', welcome);

const hydrate: number[] = [];
for (let repeat = 0; repeat < 20; repeat += 1) {
  const fresh = open(storage);
  const start = performance.now();
  await fresh.hydrateFromStorage();
  hydrate.push(performance.now() - start);
  fresh.dispose();
}
summarize(`hydrate, ${String(HYDRATE_LOG)}-event log`, hydrate);
server.dispose();
