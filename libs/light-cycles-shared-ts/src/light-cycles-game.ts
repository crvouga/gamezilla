import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import type {
  GamePositionRules,
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  defineSimulation,
  type RegisteredSimulation,
} from '@pkgs/turn-game-shared-ts/game-simulation';
import { lightCyclesAutomation } from './light-cycles-automation';
import { lightCyclesBotInput } from './light-cycles-bot';
import {
  LIGHT_CYCLES_RIDERS,
  LIGHT_CYCLES_SEATS,
  lightCyclesConfig,
} from './light-cycles-config';
import { courseChoice, courseOf, validCourse } from './light-cycles-course';
import { parseLightCyclesInput } from './light-cycles-input';
import {
  type LightCyclesMode,
  lightCyclesMode,
  lightCyclesModeConfig,
  lightCyclesPositionCodec,
  lightCyclesStart,
} from './light-cycles-position';
import {
  lightCyclesCheckpointKey,
  lightCyclesPhase,
  lightCyclesResult,
} from './light-cycles-result';
import { retireLightCyclesRider } from './light-cycles-retire';
import { createLightCyclesStep } from './light-cycles-step';

const config = lightCyclesConfig();

export const LIGHT_CYCLES_GRACE_MS = 3000;

export function lightCyclesSideLabel(side: GameSide): string {
  return LIGHT_CYCLES_RIDERS[side].name;
}

function positionRules(mode: LightCyclesMode): GamePositionRules {
  const codec = lightCyclesPositionCodec(mode);
  const decodeOrThrow = (position: string) => {
    const state = codec.decode(position);
    if (state === null) throw new Error('invalid Light Cycles position');
    return state;
  };
  return {
    id: mode.id,
    family: 'light-cycles',
    sides: LIGHT_CYCLES_SEATS[mode.count],
    initial: () => codec.encode(lightCyclesStart(mode, config.targetScore)),
    recognizes: (position) => codec.decode(position) !== null,
    configuration: {
      apply: (position, choice) => {
        const state = decodeOrThrow(position);
        const course = courseChoice(state, choice);
        if (course === null) return null;
        const target = /^[1-9]$/.test(choice)
          ? Number(choice)
          : state.targetScore;
        const start = { ...lightCyclesStart(mode, target), ...course };
        return validCourse(start) ? codec.encode(start) : null;
      },
      restart: (position) => {
        const state = decodeOrThrow(position);
        return codec.encode({
          ...lightCyclesStart(mode, state.targetScore),
          ...courseOf(state),
        });
      },
    },
  };
}

function simulationOf(mode: LightCyclesMode): RegisteredSimulation {
  const modeConfig = lightCyclesModeConfig(mode);
  const step = createLightCyclesStep(modeConfig);
  const bot = lightCyclesBotInput(modeConfig);
  return defineSimulation(
    {
      initialize: () => lightCyclesStart(mode, config.targetScore),
      step,
      parseInput: parseLightCyclesInput,
      result: lightCyclesResult,
      phase: lightCyclesPhase,
      checkpointKey: lightCyclesCheckpointKey,
    },
    lightCyclesPositionCodec(mode),
    {
      tickRate: config.tickRate,
      snapshotRate: config.snapshotRate,
      maxCatchUpTicks: config.maxCatchUpTicks,
      maxQueuedInputs: config.maxQueuedInputs,
      maxInputLeadTicks: config.maxInputLeadTicks,
    },
    {
      bots: { input: bot },
      presentation: {
        canPresentPrediction: (confirmed, predicted) =>
          predicted.phase === 'running' ||
          predicted.phase === 'countdown' ||
          (predicted.phase === confirmed.phase &&
            predicted.phaseTick === confirmed.phaseTick),
      },
      input: { mode: 'commands', maxPendingPerPlayer: 4, maxAgeTicks: 30 },
      rounds: {
        current: (state) => state.round,
        ofInput: (input) => input.round,
      },
      disconnection: {
        policy: 'continue',
        graceMs: LIGHT_CYCLES_GRACE_MS,
        retire: retireLightCyclesRider,
      },
    }
  );
}

function record(mode: LightCyclesMode) {
  const codec = lightCyclesPositionCodec(mode);
  return (
    position: string,
    _history: string,
    metadata: {
      readonly participants: readonly {
        readonly name: string;
        readonly rating: string | null;
      }[];
      readonly outcome: GameWinner;
      readonly reason: string | null;
    }
  ) => {
    const state = codec.decode(position);
    return JSON.stringify({
      game: mode.id,
      ...courseOf(state ?? {}),
      participants: metadata.participants,
      outcome: metadata.outcome,
      reason: metadata.reason,
      scores: state?.scores ?? null,
      rounds: state?.round ?? null,
      targetScore: state?.targetScore ?? null,
    });
  };
}

export function defineLightCyclesMode(mode: LightCyclesMode) {
  const simulation = simulationOf(mode);
  const id = mode.id;
  const count = mode.count;
  return defineGame({
    rules: positionRules(mode),
    simulation,
    continuousAutomation: lightCyclesAutomation(simulation),
    capabilities: {
      'vs-human': { ...(count === 2 ? { localPlayers: true as const } : {}) },
      'vs-bot': {
        bots: { difficulties: ['easy', 'medium', 'hard'] },
      },
      matchmaking: {
        namespace: `${id}/`,
        notice: {
          side: lightCyclesSideLabel,
          ending: (reason) =>
            reason === 'target score'
              ? 'The target score was reached.'
              : reason === 'round limit'
                ? 'The 15th round was played.'
                : undefined,
        },
      },
      history: { record: record(mode) },
    },
  });
}

export const lightCyclesDuelShared = defineLightCyclesMode(lightCyclesMode(2));
export const lightCyclesTrioShared = defineLightCyclesMode(lightCyclesMode(3));
export const lightCyclesQuadShared = defineLightCyclesMode(lightCyclesMode(4));
