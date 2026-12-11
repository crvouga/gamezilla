import { simulationDeviceRoom } from '@libs/game-session-harness-ts/simulation-device-room';
import { simulationRoomFixture } from '@libs/game-session-harness-ts/simulation-room-fixture';
import {
  browserTimers,
  connectSimulationRoomFixture,
  displayFrames,
  type RealtimeDeviceProfile,
  slowLiveStorage,
} from '@libs/game-session-harness-ts/simulation-room-presentation';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  type SimulationSnapshotPayload,
  SimulationStateChanged,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  pongGameShared,
  pongPositionCodec,
} from '@libs/pong-shared-ts/pong-game';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { ROOM_VIRTUAL_RUNTIME } from '@pkgs/room-root-harness-ts/boot';
import { createRoomHarnessRuntime } from '@pkgs/room-root-harness-ts/create-room-harness';
import {
  type FrameSample,
  frameEvidence,
  type PongFrameReport,
  summarizeFrames,
} from './pong-frame-report';

const simulation = present(
  pongGameShared.registration.simulation,
  'pongGameShared.registration.simulation'
);
const config = { tickRate: simulation.timing.tickRate };

export type PongFrameProfile = RealtimeDeviceProfile & {
  readonly play: 'bot' | 'two-devices';
};

function rallyPosition(seed: string): string {
  const engine = new FixedStepSimulation(
    simulation.initialize(seed),
    simulation.step,
    { ...simulation.timing, seed }
  );
  for (let tick = 0; tick < simulation.timing.tickRate * 3.75; tick++)
    engine.advanceTicks(1);
  return simulation.codec.encode(engine.snapshot().state);
}

type Device = {
  readonly id: 'alice' | 'bob';
  readonly side: 'white' | 'black';
  shown: PongState | null;
  readonly received: { tick: number; at: number; state: PongState }[];
};

type ShownView = {
  readonly position: string | null;
  readonly paused: boolean;
  readonly stale: boolean;
};

type FrameRoom = Parameters<typeof connectSimulationRoomFixture>[1]['room'];

type FrameDeviceArgs = {
  readonly session: Session;
  readonly profile: PongFrameProfile;
  readonly room: FrameRoom;
  readonly timers: ReturnType<typeof browserTimers>;
  readonly display: ReturnType<typeof displayFrames>;
  readonly now: () => number;
  readonly errors: unknown[];
  readonly device: Device;
};

function framePeople(profile: PongFrameProfile): Device['id'][] {
  return profile.play === 'bot' ? ['alice'] : ['alice', 'bob'];
}

function newDevice(person: Device['id']): Device {
  return {
    id: person,
    side: person === 'alice' ? 'white' : 'black',
    shown: null,
    received: [],
  };
}

function presentShown(device: Device, errors: unknown[]) {
  return (view: ShownView) => {
    const state =
      view.position === null ? null : pongPositionCodec.decode(view.position);
    if (view.position !== null && state === null)
      errors.push(new Error('invalid presented court'));
    device.shown = view.paused || view.stale ? null : state;
  };
}

function recordReceived(
  room: FrameRoom,
  device: Device,
  now: () => number
): () => void {
  return room.subscribeSignal((message) => {
    if (SimulationStateChanged.is(message)) {
      const payload: SimulationSnapshotPayload = message.payload;
      const state = pongPositionCodec.decode(payload.state);
      if (state !== null)
        device.received.push({ tick: payload.tick, at: now(), state });
    }
  });
}

function connectFrameDevice(args: FrameDeviceArgs) {
  const { session, profile, device, errors } = args;
  const room = simulationDeviceRoom(args.room, device.id);
  session.onDispose(recordReceived(room, device, args.now));
  const connection = connectSimulationRoomFixture(pongGameShared, {
    owner: device.id,
    clientId: device.id,
    room: slowLiveStorage(room, session, profile.storageMs),
    clock: session.ports.clock,
    timers: args.timers,
    frames: args.display,
    createId: session.ports.createId,
    changed: presentShown(device, errors),
    failed: (error) => errors.push(error),
  });
  return connection;
}

function frameClocks(session: Session, profile: PongFrameProfile) {
  const now = () => session.ports.clock.now();
  const timers = browserTimers(
    session.ports.timers,
    () => session.ports.random(),
    profile.timerLateMs
  );
  const display = displayFrames(session.ports.timers, now, profile.displayHz);
  session.onDispose(display.stop);
  return { now, timers, display };
}

async function createFramePong(session: Session, profile: PongFrameProfile) {
  const id = session.ports.createId();
  const people = framePeople(profile);
  const kit = await createRoomHarnessRuntime({
    session,
    module: simulationRoomFixture(
      {
        game: pongGameShared,
        id,
        viewers: [],
        players: profile.play === 'bot' ? ['alice', null] : ['alice', 'bob'],
        position: rallyPosition(id),
      },
      session.ports.clock,
      session.ports.random
    ),
    topic: 'space:pong-frames',
  });
  Object.assign(session, { waitForIdle: kit.drain });
  const { now, timers, display } = frameClocks(session, profile);
  const devices: Device[] = [];
  const connections = new Map<
    Device['id'],
    ReturnType<typeof connectSimulationRoomFixture>
  >();
  const errors: unknown[] = [];
  for (const person of people) {
    const client = await kit.addClient({ id: person });
    await kit.drain();
    kit.net(person).set(profile.network);
    const device = newDevice(person);
    devices.push(device);
    const connection = connectFrameDevice({
      session,
      profile,
      room: present(client.room(), 'client.room()'),
      timers,
      display,
      now,
      errors,
      device,
    });
    connections.set(person, connection);
    session.onDispose(connection.dispose);
  }
  const samples = new Map<Device['id'], FrameSample[]>(
    people.map((person) => [person, []])
  );
  return {
    session,
    kit,
    profile,
    devices,
    connections,
    errors,
    samples,
    display,
    now,
  };
}

export type PongFrames = Awaited<ReturnType<typeof createFramePong>>;

const REACTION_MS = 100;
const PADDLE_REACH = 800 / 2 - 72 - 1;
const PADDLE_CENTER = 400;
const DEAD_ZONE = 30;

function steerDirection(gap: number): -1 | 0 | 1 {
  if (Math.abs(gap) < DEAD_ZONE) return 0;
  return gap > 0 ? 1 : -1;
}

function isBlocked(paddleY: number, direction: -1 | 0 | 1): boolean {
  const offset = paddleY - PADDLE_CENTER;
  return Math.abs(offset) >= PADDLE_REACH && offset * direction > 0;
}

function playingShown(device: Device): PongState | null {
  const shown = device.shown;
  return shown !== null && shown.phase === 'playing' ? shown : null;
}

function reactionDue(
  s: PongFrames,
  device: Device,
  changedAt: Map<string, number>
): boolean {
  const sinceChange =
    s.now() - (changedAt.get(device.id) ?? Number.NEGATIVE_INFINITY);
  return sinceChange >= REACTION_MS;
}

function steer(
  s: PongFrames,
  device: Device,
  held: Map<string, -1 | 0 | 1>,
  changedAt: Map<string, number>
) {
  const shown = playingShown(device);
  if (shown === null || !reactionDue(s, device, changedAt)) return null;
  const paddle = shown.paddles[device.side === 'white' ? 'left' : 'right'];
  const direction = steerDirection(shown.ball.y - paddle.y);
  if (held.get(device.id) === direction) return null;
  held.set(device.id, direction);
  changedAt.set(device.id, s.now());
  present(
    s.connections.get(device.id),
    's.connections .get(device.id)'
  ).replica.control(device.side, { kind: 'direction', direction });
  if (direction === 0 || isBlocked(paddle.y, direction)) return null;
  return { direction, y: paddle.y, at: s.now() };
}

type People = {
  readonly held: Map<string, -1 | 0 | 1>;
  readonly changedAt: Map<string, number>;
  readonly pressed: Map<string, { direction: -1 | 1; y: number; at: number }>;
  readonly responses: { atMs: number; value: number }[];
};

function watchDevice(
  s: PongFrames,
  people: People,
  device: Device,
  at: number
) {
  const press = people.pressed.get(device.id);
  const shown = device.shown;
  const own = device.side === 'white' ? ('left' as const) : ('right' as const);
  if (
    press !== undefined &&
    shown !== null &&
    (shown.paddles[own].y - press.y) * press.direction >= 1
  ) {
    people.responses.push({ atMs: at, value: at - press.at });
    people.pressed.delete(device.id);
  }
  present(s.samples.get(device.id), 's.samples.get(device.id)').push({
    at,
    state: shown,
    tick: displayedTick(device, shown),
    own,
    held: people.held.get(device.id) ?? 0,
  });
  const next = steer(s, device, people.held, people.changedAt);
  if (next !== null && !people.pressed.has(device.id))
    people.pressed.set(device.id, {
      direction: next.direction,
      y: next.y,
      at: next.at,
    });
}

export async function measurePongFrames(
  s: PongFrames
): Promise<PongFrameReport> {
  await s.kit.runFor(1000);
  const people: People = {
    held: new Map(),
    changedAt: new Map(),
    pressed: new Map(),
    responses: [],
  };
  s.display.onVsync((at) => {
    for (const device of s.devices) watchDevice(s, people, device, at);
  });
  await s.kit.runFor(s.profile.seconds * 1000);
  const device = present(s.devices[0], 's.devices[0]');
  return summarizeFrames({
    evidence: frameEvidence({
      samples: present(s.samples.get(device.id), 's.samples.get(device.id)'),
      received: device.received,
      tickRate: config.tickRate,
      responses: people.responses,
    }),
    received: device.received,
    errors: s.errors.length,
  });
}

function displayedTick(device: Device, shown: PongState | null) {
  if (shown === null || shown.phase !== 'playing') return null;
  const received = device.received;
  for (let index = received.length - 1; index > 0; index--) {
    const after = present(received[index], 'received[index]');
    const before = present(received[index - 1], 'received[index - 1]');
    if (
      before.state.feedback.points !== shown.feedback.points ||
      after.state.feedback.points !== shown.feedback.points
    )
      continue;
    const dx = after.state.ball.x - before.state.ball.x;
    if (dx === 0) continue;
    const fraction = (shown.ball.x - before.state.ball.x) / dx;
    if (fraction >= -1e-6 && fraction <= 1 + 1e-6)
      return before.tick + fraction * (after.tick - before.tick);
    if (index < received.length - 8) break;
  }
  return null;
}

export const pongFrameSystem = defineSystem({
  name: 'pong-frames',
  runtimes: [ROOM_VIRTUAL_RUNTIME],
  create: createFramePong,
  actions: [],
});
