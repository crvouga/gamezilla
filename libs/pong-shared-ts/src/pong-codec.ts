import type { SimulationCodec } from '@pkgs/turn-game-shared-ts/simulation';
import type { PongConfig } from './pong-config';
import type { PongPaddle, PongState } from './pong-state';
import { isPongStateShape } from './pong-state-guard';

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

function isPongState(value: unknown, config: PongConfig): value is PongState {
  if (!isPongStateShape(value, config)) return false;
  const speed = Math.hypot(value.ball.vx, value.ball.vy);
  return validPhase(value, config) && speed <= config.maxBallSpeed + 1e-8;
}

function paddleFields(paddle: PongPaddle): PongPaddle {
  return { y: paddle.y, input: paddle.input, inputTick: paddle.inputTick };
}

function canonical(state: PongState): PongState {
  const { ball, score, feedback } = state;
  return {
    targetScore: state.targetScore,
    phase: state.phase,
    countdown: state.countdown,
    servingToward: state.servingToward,
    paddles: {
      left: paddleFields(state.paddles.left),
      right: paddleFields(state.paddles.right),
    },
    ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy },
    score: { left: score.left, right: score.right },
    winner: state.winner,
    feedback: {
      walls: feedback.walls,
      paddles: feedback.paddles,
      points: feedback.points,
      serves: feedback.serves,
    },
  };
}

function parseJson(encoded: string): unknown {
  try {
    return JSON.parse(encoded);
  } catch {
    return undefined;
  }
}

export function pongCodec(config: PongConfig): SimulationCodec<PongState> {
  return {
    encode: (state) => {
      if (!isPongState(state, config)) throw new Error('invalid Pong state');
      return JSON.stringify(canonical(state));
    },
    decode: (encoded) => {
      const value = parseJson(encoded);
      return isPongState(value, config) ? canonical(value) : null;
    },
  };
}
