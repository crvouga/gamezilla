import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import type { PongConfig } from './pong-config';
import { pongInputOf } from './pong-state-guard';
import type { PongVariant } from './pong-variant';

export const PONG_SIDES = ['left', 'right'] as const;
export type PongSide = (typeof PONG_SIDES)[number];

export type PongInput =
  | { readonly kind: 'serve'; readonly point: number }
  | { readonly kind: 'direction'; readonly direction: -1 | 0 | 1 }
  | { readonly kind: 'target'; readonly target: number };
export const PONG_NEUTRAL_INPUT: PongInput = Object.freeze({
  kind: 'direction',
  direction: 0,
});

export function parsePongInput(value: unknown): PongInput | null {
  return pongInputOf(value);
}

export type PongPaddle = {
  readonly y: number;
  readonly input: PongInput;
  readonly inputTick: number;
};

export type PongBall = {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
};
export type PongState = {
  readonly variant?: PongVariant | undefined;
  readonly targetScore: number;
  readonly phase: 'countdown' | 'playing' | 'completed';
  readonly countdown: number;
  readonly servingToward: PongSide;
  readonly paddles: Readonly<Record<PongSide, PongPaddle>>;
  readonly ball: PongBall;
  readonly score: Readonly<Record<PongSide, number>>;
  readonly winner: PongSide | null;
  readonly feedback: {
    readonly walls: number;
    readonly paddles: number;
    readonly points: number;
    readonly serves: number;
  };
};

export function initialPongState(
  config: PongConfig,
  random: Random
): PongState {
  const paddle = (): PongPaddle => ({
    y: config.height / 2,
    input: PONG_NEUTRAL_INPUT,
    inputTick: 0,
  });
  return {
    targetScore: config.targetScore,
    phase: 'countdown',
    countdown: config.countdownTicks,
    servingToward: random() < 0.5 ? 'left' : 'right',
    paddles: { left: paddle(), right: paddle() },
    ball: { x: config.width / 2, y: config.height / 2, vx: 0, vy: 0 },
    score: { left: 0, right: 0 },
    winner: null,
    feedback: { walls: 0, paddles: 0, points: 0, serves: 0 },
  };
}

export function otherPongSide(side: PongSide): PongSide {
  return side === 'left' ? 'right' : 'left';
}
