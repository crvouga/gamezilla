import type { PongConfig } from '@libs/pong-shared-ts/pong-config';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import type { SimulationCodec } from '@pkgs/turn-game-shared-ts/simulation';
import { z } from 'zod';

const inputSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('direction'),
      direction: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
    })
    .strict(),
  z
    .object({ kind: z.literal('target'), target: z.number().min(0).max(1) })
    .strict(),
]);

export function referencePongInput(value: unknown): unknown {
  const parsed = inputSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const integer = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

function scoresUnderTarget(state: PongState): boolean {
  return (
    state.score.left < state.targetScore &&
    state.score.right < state.targetScore
  );
}

function feedbackMatchesScore(state: PongState): boolean {
  return (
    state.feedback.points === state.score.left + state.score.right &&
    state.feedback.serves <= state.feedback.points + 1
  );
}

function ballCentered(state: PongState, config: PongConfig): boolean {
  return (
    state.ball.x === config.width / 2 &&
    state.ball.y === config.height / 2 &&
    state.ball.vx === 0 &&
    state.ball.vy === 0
  );
}

function playingPhaseValid(state: PongState, config: PongConfig): boolean {
  return (
    scoresUnderTarget(state) &&
    state.winner === null &&
    state.countdown === 0 &&
    Math.hypot(state.ball.vx, state.ball.vy) >= config.ballSpeed - 1e-8
  );
}

function countdownPhaseValid(state: PongState): boolean {
  return (
    scoresUnderTarget(state) && state.winner === null && state.countdown > 0
  );
}

function completedPhaseValid(state: PongState): boolean {
  const winner = state.winner;
  return (
    winner !== null &&
    state.countdown === 0 &&
    state.score[winner] === state.targetScore &&
    state.score[winner === 'left' ? 'right' : 'left'] < state.targetScore
  );
}

function validPhase(state: PongState, config: PongConfig): boolean {
  if (!feedbackMatchesScore(state)) return false;
  if (state.phase === 'playing') return playingPhaseValid(state, config);
  if (!ballCentered(state, config)) return false;
  if (state.phase === 'countdown') return countdownPhaseValid(state);
  return completedPhaseValid(state);
}

function paddleSchema(config: PongConfig) {
  return z
    .object({
      y: z
        .number()
        .min(config.paddleHeight / 2)
        .max(config.height - config.paddleHeight / 2),
      input: z.custom<PongState['paddles']['left']['input']>(
        (value) => referencePongInput(value) !== null
      ),
      inputTick: integer,
    })
    .strict();
}

function ballSchema(config: PongConfig) {
  return z
    .object({
      x: z
        .number()
        .min(-config.ballRadius)
        .max(config.width + config.ballRadius),
      y: z
        .number()
        .min(config.ballRadius)
        .max(config.height - config.ballRadius),
      vx: z.number(),
      vy: z.number(),
    })
    .strict();
}

const scoreSchema = z
  .object({
    left: integer.max(99),
    right: integer.max(99),
  })
  .strict();

const feedbackSchema = z
  .object({
    walls: integer,
    paddles: integer,
    points: integer,
    serves: integer,
  })
  .strict();

function stateSchema(config: PongConfig) {
  const paddle = paddleSchema(config);
  return z
    .object({
      targetScore: integer.min(1).max(99),
      phase: z.enum(['countdown', 'playing', 'completed']),
      countdown: integer.max(config.countdownTicks),
      servingToward: z.enum(['left', 'right']),
      paddles: z.object({ left: paddle, right: paddle }).strict(),
      ball: ballSchema(config),
      score: scoreSchema,
      winner: z.enum(['left', 'right']).nullable(),
      feedback: feedbackSchema,
    })
    .strict()
    .refine(
      (state) =>
        validPhase(state, config) &&
        Math.hypot(state.ball.vx, state.ball.vy) <= config.maxBallSpeed + 1e-8
    );
}

export function referencePongCodec(
  config: PongConfig
): SimulationCodec<PongState> {
  const schema = stateSchema(config);
  return {
    encode: (state) => JSON.stringify(schema.parse(state)),
    decode: (encoded) => {
      try {
        const parsed = schema.safeParse(JSON.parse(encoded));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
