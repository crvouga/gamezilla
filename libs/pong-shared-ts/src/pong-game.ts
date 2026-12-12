import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import type {
  GamePositionRules,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { defineSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationCodec } from '@pkgs/turn-game-shared-ts/simulation';
import { pongAutomation } from './pong-automation';
import { pongBot } from './pong-bot';
import { pongCodec } from './pong-codec';
import { pongConfig } from './pong-config';
import { createPongInterpolation } from './pong-interpolation';
import { createPongPredictionError } from './pong-presentation';
import {
  initialPongState,
  PONG_NEUTRAL_INPUT,
  type PongState,
  parsePongInput,
} from './pong-state';
import { createPongStep } from './pong-step';

import { configurePong, freshVariant } from './pong-variant';

const config = pongConfig();
const serialized = pongCodec(config);

function createPongPositionCodec(codec: SimulationCodec<PongState>) {
  let lastPosition: string | undefined;
  let lastState: PongState | null = null;
  return {
    encode: (state: PongState) => `pong:${codec.encode(state)}`,
    decode: (position: string) => {
      if (position !== lastPosition) {
        lastState = position.startsWith('pong:')
          ? codec.decode(position.slice(5))
          : null;
        lastPosition = position;
      }
      return lastState;
    },
  };
}

export const pongPositionCodec = createPongPositionCodec(serialized);
const requirePosition = (position: string) => {
  const state = pongPositionCodec.decode(position);
  if (state === null) throw new Error('invalid Pong position');
  return state;
};
const initial = () =>
  pongPositionCodec.encode(initialPongState(config, () => 0));
const step = createPongStep(config);
const sideLabel = (side: GameSide) => (side === 'white' ? 'Left' : 'Right');

const positions: GamePositionRules = {
  id: 'pong',
  initial,
  recognizes: (position) => pongPositionCodec.decode(position) !== null,
  configuration: {
    apply: (position, choice) => {
      const state = pongPositionCodec.decode(position);
      const next = state && configurePong(state, choice);
      return next ? pongPositionCodec.encode(next) : null;
    },
    restart: (position) => {
      const { targetScore, variant } = requirePosition(position);
      return pongPositionCodec.encode({
        ...initialPongState(pongConfig({ targetScore }), () => 0),
        ...(variant && {
          variant: freshVariant(variant),
        }),
      });
    },
  },
};

const simulation = defineSimulation(
  {
    initialize: (random) => initialPongState(config, random),
    step: (state, inputs, context) =>
      step(
        state,
        inputs.map((input) => ({
          ...input,
          playerId:
            input.playerId === 'white'
              ? 'left'
              : input.playerId === 'black'
                ? 'right'
                : input.playerId,
        })),
        context
      ),
    parseInput: parsePongInput,
    result: (state) =>
      state.winner === null
        ? null
        : {
            winner: state.winner === 'left' ? 'white' : 'black',
            reason: 'score target',
          },
    phase: (state) => (state.phase === 'playing' ? 'running' : state.phase),
    checkpointKey: (state) => String(state.feedback.points),
    resetInputs: (state) => ({
      ...state,
      paddles: {
        left: { ...state.paddles.left, input: PONG_NEUTRAL_INPUT },
        right: { ...state.paddles.right, input: PONG_NEUTRAL_INPUT },
      },
    }),
  },
  pongPositionCodec,
  {
    tickRate: config.tickRate,
    snapshotRate: config.snapshotRate,
    maxCatchUpTicks: config.maxCatchUpTicks,
    maxQueuedInputs: config.maxQueuedInputs,
    maxInputLeadTicks: config.maxInputLeadTicks,
  },
  {
    bots: {
      input: (state, side, difficulty, context) =>
        pongBot(
          config,
          side === 'white' ? 'left' : 'right',
          difficulty
        )(state, context),
    },
    presentation: {
      interpolate: createPongInterpolation(config),
      predictionError: createPongPredictionError(config),
    },
  }
);

export const pongGameShared = defineGame({
  rules: positions,
  simulation,
  continuousAutomation: pongAutomation(simulation),
  capabilities: {
    'vs-human': { localPlayers: true },
    'vs-bot': {
      bots: { difficulties: ['easy', 'medium', 'hard'] },
    },
    matchmaking: {
      namespace: 'pong/',
      notice: {
        side: sideLabel,
        ending: (reason) =>
          reason === 'score target'
            ? 'The score target was reached.'
            : undefined,
      },
    },
    history: {
      record: (position, _history, metadata) =>
        JSON.stringify({
          game: 'pong',
          participants: metadata.participants,
          outcome: metadata.outcome,
          reason: metadata.reason,
          score: requirePosition(position).score,
          targetScore: requirePosition(position).targetScore,
          variant: requirePosition(position).variant,
        }),
    },
  },
});
