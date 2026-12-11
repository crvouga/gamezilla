import { simulationDeviceRoom } from '@libs/game-session-harness-ts/simulation-device-room';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import { LIGHT_CYCLES_CONFIG } from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  type LightCyclesHeading,
  oppositeHeading,
} from '@libs/light-cycles-shared-ts/light-cycles-heading';
import {
  type LightCyclesState,
  lightCyclesRider,
  plannedHeading,
} from '@libs/light-cycles-shared-ts/light-cycles-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import { ROOM_VIRTUAL_RUNTIME } from '@pkgs/room-root-harness-ts/boot';
import {
  createModelArena,
  MODEL_MOVEMENT_TICKS,
  MODEL_RIDERS,
  MODEL_WATCHER,
  type ModelArena,
  type ModelGame,
  type ModelPerson,
  type ModelRider,
  refreshModelArena,
  tickModelArena,
} from './light-cycles-model-arena';

const FORGED_SEQUENCE_BASE = 1_000_000;

function seated(arena: ModelArena, rider: ModelRider): boolean {
  return arena.arena.seats.includes(MODEL_RIDERS[rider].seat);
}

function turnQueues(
  state: LightCyclesState,
  rider: ModelRider,
  heading: LightCyclesHeading
): boolean {
  const current = lightCyclesRider(state, MODEL_RIDERS[rider].seat);
  if (current === null || !current.alive) return false;
  if (state.phase !== 'countdown' && state.phase !== 'running') return false;
  const planned = plannedHeading(current);
  return (
    current.turns.length < LIGHT_CYCLES_CONFIG.maxQueuedTurns &&
    heading !== planned &&
    heading !== oppositeHeading(planned)
  );
}

function nextTickIsFree(state: LightCyclesState): boolean {
  if (state.phase === 'countdown')
    return state.phaseTick + 1 < LIGHT_CYCLES_CONFIG.countdownTicks;
  return (state.phaseTick + 1) % MODEL_MOVEMENT_TICKS !== 0;
}

async function sendRefused(
  arena: ModelArena,
  person: ModelPerson,
  rider: ModelRider,
  value: { readonly round: number; readonly heading: string }
): Promise<void> {
  const latest = present(
    arena.peers.get(MODEL_WATCHER),
    'arena.peers.get(MODEL_WATCHER)'
  ).latest;
  arena.forged += 1;
  const room = present(
    present(
      arena.kit.clients.get(person),
      'arena.kit.clients .get(person)'
    ).room(),
    'arena.kit.clients .get(person)! .room()'
  );
  const id = simulationDeviceRoom(room, person).sendSignal(
    SubmitSimulationInput({
      version: 1,
      epoch: latest?.epoch ?? 'no-game',
      playerId: MODEL_RIDERS[rider].seat,
      sequence: FORGED_SEQUENCE_BASE + arena.forged,
      tick: latest?.tick ?? 0,
      value,
    })
  );
  await arena.kit.drain();
  if (id === null)
    arena.problems.push(`${person}'s device could not send its turn`);
  else if (!arena.tap.rejections.some((item) => item.commandId === id))
    arena.problems.push(
      `${person}'s ${value.heading} for ${rider} in round ${value.round} was not refused`
    );
}

export const steerModelRider = defineAction({
  name: 'steerModelRider',
  act: async (
    arena: ModelArena,
    person: ModelPerson,
    rider: ModelRider,
    heading: LightCyclesHeading
  ) => {
    const state = arena.arena;
    const value = { round: state.round, heading };
    if (MODEL_RIDERS[rider].person !== person || !seated(arena, rider)) {
      await sendRefused(arena, person, rider, value);
    } else {
      const sent = present(
        arena.peers.get(person),
        'arena.peers .get(person)'
      ).replica.control(MODEL_RIDERS[rider].seat, value);
      await arena.kit.drain();
      if (turnQueues(state, rider, heading)) {
        if (!sent)
          arena.problems.push(`${person}'s device did not send the turn`);
        if (!nextTickIsFree(state))
          throw new Error('no tick is left before the step to apply the turn');
        await tickModelArena(arena);
      }
    }
    await refreshModelArena(arena);
  },
});

export const sendLateTurn = defineAction({
  name: 'sendLateTurn',
  act: async (
    arena: ModelArena,
    person: ModelPerson,
    rider: ModelRider,
    heading: LightCyclesHeading
  ) => {
    const state = arena.arena;
    const round = state.phase === 'completed' ? state.round : state.round - 1;
    if (round < 1) throw new Error('round 1 has no earlier round');
    await sendRefused(arena, person, rider, { round, heading });
    await refreshModelArena(arena);
  },
});

async function tickUntil(arena: ModelArena, ticks: number): Promise<void> {
  for (let tick = 0; tick < ticks; tick++) await tickModelArena(arena);
  await refreshModelArena(arena);
}

export const endCountdown = defineAction({
  name: 'endCountdown',
  act: (arena: ModelArena) =>
    tickUntil(
      arena,
      LIGHT_CYCLES_CONFIG.countdownTicks - arena.arena.phaseTick
    ),
});

export const takeRidersStep = defineAction({
  name: 'takeRidersStep',
  act: (arena: ModelArena) =>
    tickUntil(
      arena,
      MODEL_MOVEMENT_TICKS - (arena.arena.phaseTick % MODEL_MOVEMENT_TICKS)
    ),
});

export const endRoundResult = defineAction({
  name: 'endRoundResult',
  act: (arena: ModelArena) =>
    tickUntil(
      arena,
      LIGHT_CYCLES_CONFIG.roundOverTicks - arena.arena.phaseTick
    ),
});

export const passSeconds = defineAction({
  name: 'passSeconds',
  act: async (arena: ModelArena, seconds: number) => {
    await arena.kit.runFor(seconds * 1000);
    await refreshModelArena(arena);
  },
});

export const modelArenaKeepsTime = defineProperty({
  name: 'model-arena-keeps-time',
  check: (arena: ModelArena) => {
    if (arena.problems.length > 0) throw new Error(arena.problems.join('\n'));
  },
});

const LIGHT_CYCLES_MODEL_SYSTEM_ARGS: { game: ModelGame; target: number } = {
  game: 'duel',
  target: 1,
};

export const lightCyclesModelArena = defineSystem({
  name: 'light-cycles-model-arena',
  args: LIGHT_CYCLES_MODEL_SYSTEM_ARGS,
  runtimes: [ROOM_VIRTUAL_RUNTIME],
  create: createModelArena,
  actions: [
    steerModelRider,
    sendLateTurn,
    endCountdown,
    takeRidersStep,
    endRoundResult,
    passSeconds,
  ],
  properties: [modelArenaKeepsTime],
});
