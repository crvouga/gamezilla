import type { PongConfig } from './pong-config';
import {
  otherPongSide,
  type PongBall,
  type PongSide,
  type PongState,
} from './pong-state';

export type PongVariant = {
  readonly spin: boolean;
  readonly scoring: 'classic' | 'deuce' | 'rally';
  readonly curve: number;
  readonly rally: number;
  readonly best: number;
};

export function freshVariant({
  spin,
  scoring,
}: Pick<PongVariant, 'spin' | 'scoring'>): PongVariant | undefined {
  return spin || scoring !== 'classic'
    ? { spin, scoring, curve: 0, rally: 0, best: 0 }
    : undefined;
}

function withVariant(
  state: PongState,
  spin: boolean,
  scoring: PongVariant['scoring']
): PongState {
  const variant = freshVariant({ spin, scoring });
  return variant ? { ...state, variant } : state;
}

export function configurePong(
  state: PongState,
  choice: string
): PongState | null {
  if (
    state.phase !== 'countdown' ||
    state.feedback.serves ||
    state.feedback.points
  )
    return null;
  if (/^[1-9][0-9]?$/.test(choice))
    return { ...state, targetScore: Number(choice) };
  return applyMode(state, choice);
}

function applyMode(state: PongState, choice: string): PongState | null {
  const { variant, ...base } = state;
  const spin = variant?.spin ?? false;
  const scoring = variant?.scoring ?? 'classic';
  switch (choice) {
    case 'returns=classic':
      return withVariant(base, false, scoring);
    case 'returns=spin':
      return withVariant(base, true, scoring);
    case 'scoring=classic':
      return withVariant(base, spin, 'classic');
    case 'scoring=deuce':
      return withVariant(base, spin, 'deuce');
    case 'scoring=rally':
      return withVariant(base, spin, 'rally');
    default:
      return null;
  }
}

export function rallyValue(rally: number): number {
  return rally >= 4 ? 3 : rally >= 2 ? 2 : 1;
}

export function pointValue(state: PongState): number {
  return state.variant?.scoring === 'rally'
    ? rallyValue(state.variant.rally)
    : 1;
}

export function winsPointTarget(
  state: PongState,
  side: PongSide,
  points: number
): boolean {
  if (points < state.targetScore) return false;
  return (
    state.variant?.scoring !== 'deuce' ||
    points >= state.score[otherPongSide(side)] + 2 ||
    points >= suddenDeathTarget(state)
  );
}

export function suddenDeathTarget(state: PongState): number {
  return state.targetScore + 5;
}

export function afterReturns(
  variant: PongVariant,
  hits: number,
  curve: number
): PongVariant {
  if (!hits && curve === variant.curve) return variant;
  const rally = variant.rally + hits;
  return { ...variant, curve, rally, best: Math.max(variant.best, rally) };
}

export function curveFlight(
  ball: PongBall,
  curve: number,
  config: PongConfig
): PongBall {
  if (!curve || !ball.vx) return ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  const limit = config.maxBounceSlope;
  const slope =
    ball.vy / Math.abs(ball.vx) +
    (curve * speed) / (config.width * config.tickRate);
  const bounded = Math.max(-limit, Math.min(limit, slope));
  const horizontal = speed / Math.sqrt(1 + bounded * bounded);
  return {
    ...ball,
    vx: Math.sign(ball.vx) * horizontal,
    vy: horizontal * bounded,
  };
}
