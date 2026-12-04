import { simulationRoomFixture } from '@libs/game-session-harness-ts/simulation-room-fixture';
import {
  browserTimers,
  connectSimulationRoomFixture,
  displayFrames,
  type Percentiles,
  percentiles,
  type RealtimeDeviceProfile,
  slowLiveStorage,
} from '@libs/game-session-harness-ts/simulation-room-presentation';
import { lightCyclesBotInput } from '@libs/light-cycles-shared-ts/light-cycles-bot';
import { lightCyclesDuelShared } from '@libs/light-cycles-shared-ts/light-cycles-game';
import {
  lightCyclesMode,
  lightCyclesModeConfig,
  lightCyclesPositionCodec,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { ROOM_VIRTUAL_RUNTIME } from '@pkgs/room-root-harness-ts/boot';
import { createRoomHarnessRuntime } from '@pkgs/room-root-harness-ts/create-room-harness';

const game = lightCyclesDuelShared;
const simulation = present(
  game.registration.simulation,
  'game.registration.simulation'
);
const DUEL_CODEC = lightCyclesPositionCodec(lightCyclesMode(2));
const DUEL_CONFIG = lightCyclesModeConfig(lightCyclesMode(2));
const DUEL_BOT = lightCyclesBotInput(DUEL_CONFIG);

export type LightCyclesFrameProfile = RealtimeDeviceProfile & {
  readonly play: 'bot' | 'two-devices';
};

export type LightCyclesFrameReport = {
  readonly steps: number;
  readonly cellMs: number;
  readonly unevenRatio: number;
  readonly leapRatio: number;
  readonly stepIntervalMs: Percentiles;
  readonly errors: number;
  readonly evidence: readonly {
    readonly atMs: number;
    readonly value: number;
  }[];
};

type FrameDevice = {
  readonly id: string;
  readonly side: 'white' | 'black';
  shown: LightCyclesState | null;
  connection: ReturnType<typeof connectSimulationRoomFixture> | null;
};

type FrameEnv = {
  readonly profile: LightCyclesFrameProfile;
  readonly timers: ReturnType<typeof browserTimers>;
  readonly display: ReturnType<typeof displayFrames>;
  readonly errors: unknown[];
};

async function openFrameRoom(
  session: Session,
  id: string,
  profile: LightCyclesFrameProfile
) {
  const kit = await createRoomHarnessRuntime({
    session,
    module: simulationRoomFixture(
      {
        game,
        id,
        viewers: [],
        players: profile.play === 'bot' ? ['alice', null] : ['alice', 'bob'],
      },
      session.ports.clock,
      session.ports.random
    ),
    topic: 'space:light-cycles-frames',
  });
  Object.assign(session, { waitForIdle: kit.drain });
  return kit;
}

function presentView(
  device: FrameDevice,
  view: {
    readonly position: string | null;
    readonly paused: boolean;
    readonly stale: boolean;
  },
  errors: unknown[]
): void {
  const state =
    view.position === null ? null : DUEL_CODEC.decode(view.position);
  if (view.position !== null && state === null)
    errors.push(new Error('invalid presented arena'));
  device.shown = view.paused || view.stale ? null : state;
}

async function attachDevice(
  session: Session,
  kit: Awaited<ReturnType<typeof openFrameRoom>>,
  env: FrameEnv,
  person: string
): Promise<FrameDevice> {
  const client = await kit.addClient({ id: person });
  await kit.drain();
  kit.net(person).set(env.profile.network);
  const device: FrameDevice = {
    id: person,
    side: person === 'alice' ? 'white' : 'black',
    shown: null,
    connection: null,
  };
  const connection = connectSimulationRoomFixture(game, {
    owner: person,
    room: slowLiveStorage(
      present(client.room(), 'client.room()'),
      session,
      env.profile.storageMs
    ),
    clock: session.ports.clock,
    timers: env.timers,
    frames: env.display,
    createId: session.ports.createId,
    changed: (view) => presentView(device, view, env.errors),
    failed: (error) => env.errors.push(error),
  });
  device.connection = connection;
  session.onDispose(connection.dispose);
  return device;
}

async function createFrameRide(
  session: Session,
  profile: LightCyclesFrameProfile
) {
  const id = session.ports.createId();
  const kit = await openFrameRoom(session, id, profile);
  const now = () => session.ports.clock.now();
  const env: FrameEnv = {
    profile,
    timers: browserTimers(
      session.ports.timers,
      () => session.ports.random(),
      profile.timerLateMs
    ),
    display: displayFrames(session.ports.timers, now, profile.displayHz),
    errors: [],
  };
  session.onDispose(env.display.stop);
  const people = profile.play === 'bot' ? ['alice'] : ['alice', 'bob'];
  const devices: FrameDevice[] = [];
  for (const person of people)
    devices.push(await attachDevice(session, kit, env, person));
  return {
    session,
    kit,
    profile,
    devices,
    display: env.display,
    errors: env.errors,
    now,
  };
}

export type LightCyclesFrames = Awaited<ReturnType<typeof createFrameRide>>;

function ride(s: LightCyclesFrames, device: FrameDevice) {
  const shown = device.shown;
  if (shown === null || shown.phase !== 'running') return;
  const input = DUEL_BOT(shown, device.side, 'hard', {
    tick: 0,
    deltaMs: 1000 / simulation.timing.tickRate,
    elapsedMs: 0,
    random: () => s.session.ports.random(),
  });
  const own = shown.riders.find((rider) => rider.seat === device.side);
  if (own !== undefined && own.alive && input.heading !== own.heading)
    present(device.connection, 'the device connection').replica.control(
      device.side,
      input
    );
}

type Steps = {
  readonly last: Map<
    string,
    { at: number; x: number; y: number; round: number }
  >;
  readonly intervals: number[];
  readonly evidence: { atMs: number; value: number }[];
  frames: number;
  leaps: number;
};

function recordSteps(
  steps: Steps,
  shown: LightCyclesState,
  at: number,
  cellMs: number
): void {
  steps.frames++;
  for (const rider of shown.riders) {
    if (!rider.alive) continue;
    const previous = steps.last.get(rider.seat);
    const here = { at, x: rider.x, y: rider.y, round: shown.round };
    steps.last.set(rider.seat, here);
    if (previous === undefined || previous.round !== shown.round) continue;
    const cells =
      Math.abs(rider.x - previous.x) + Math.abs(rider.y - previous.y);
    if (cells === 0) {
      steps.last.set(rider.seat, previous);
      continue;
    }
    if (cells > 1) steps.leaps++;
    const interval = (at - previous.at) / cells;
    steps.intervals.push(interval);
    steps.evidence.push({ atMs: at, value: Math.abs(interval - cellMs) });
  }
}

export async function measureLightCyclesFrames(
  s: LightCyclesFrames
): Promise<LightCyclesFrameReport> {
  await s.kit.runFor(1000);
  const cellMs =
    lightCyclesModeConfig(lightCyclesMode(2)).movementTicks *
    (1000 / simulation.timing.tickRate);
  const steps: Steps = {
    last: new Map(),
    intervals: [],
    evidence: [],
    frames: 0,
    leaps: 0,
  };
  let nextTurnAt = 0;
  s.display.onVsync((at) => {
    const shown = present(s.devices[0], 's.devices[0]').shown;
    if (shown !== null && shown.phase === 'running')
      recordSteps(steps, shown, at, cellMs);
    else steps.last.clear();
    if (at >= nextTurnAt) {
      nextTurnAt = at + cellMs;
      for (const device of s.devices) ride(s, device);
    }
  });
  await s.kit.runFor(s.profile.seconds * 1000);
  const frame = 1000 / s.profile.displayHz;
  const { intervals, evidence, frames, leaps } = steps;
  return {
    steps: intervals.length,
    cellMs,
    unevenRatio:
      intervals.length === 0
        ? 0
        : intervals.filter(
            (interval) => Math.abs(interval - cellMs) >= frame - 0.01
          ).length / intervals.length,
    leapRatio: frames === 0 ? 0 : leaps / frames,
    stepIntervalMs: percentiles(intervals),
    errors: s.errors.length,
    evidence,
  };
}

export const lightCyclesFrameSystem = defineSystem({
  name: 'light-cycles-frames',
  runtimes: [ROOM_VIRTUAL_RUNTIME],
  create: createFrameRide,
  actions: [],
});
