import type { PongConfig } from './pong-config';
import type { PongBall, PongInput, PongPaddle, PongState } from './pong-state';

type Fields = Readonly<Record<string, unknown>>;

const PADDLE_KEYS = ['y', 'input', 'inputTick'] as const;
const BALL_KEYS = ['x', 'y', 'vx', 'vy'] as const;
const SIDE_KEYS = ['left', 'right'] as const;
const FEEDBACK_KEYS = ['walls', 'paddles', 'points', 'serves'] as const;
const STATE_KEYS = [
  'targetScore',
  'phase',
  'countdown',
  'servingToward',
  'paddles',
  'ball',
  'score',
  'winner',
  'feedback',
] as const;
const DIRECTION_KEYS = ['kind', 'direction'] as const;
const TARGET_KEYS = ['kind', 'target'] as const;

export function hasExactly(
  value: unknown,
  keys: readonly string[]
): value is Fields {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  const own = Object.keys(value);
  if (own.length !== keys.length) return false;
  for (const key of own) if (!keys.includes(key)) return false;
  return true;
}

function finiteIn(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function count(value: unknown, max = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isSafeInteger(value) && finiteIn(value, 0, max);
}

function isSide(value: unknown): value is 'left' | 'right' {
  return value === 'left' || value === 'right';
}

function serveInput(value: unknown): PongInput | null {
  if (hasExactly(value, ['kind', 'point']) && value['kind'] === 'serve') {
    const point = value['point'];
    return typeof point === 'number' && count(point)
      ? { kind: 'serve', point }
      : null;
  }
  return null;
}
export function pongInputOf(value: unknown): PongInput | null {
  if (hasExactly(value, DIRECTION_KEYS)) {
    const direction = value['direction'];
    if (value['kind'] !== 'direction') return null;
    if (direction !== -1 && direction !== 0 && direction !== 1) return null;
    return { kind: 'direction', direction };
  }
  if (!hasExactly(value, TARGET_KEYS) || value['kind'] !== 'target')
    return serveInput(value);
  const target = value['target'];
  return finiteIn(target, 0, 1) ? { kind: 'target', target } : null;
}

function isPaddle(value: unknown, config: PongConfig): value is PongPaddle {
  if (!hasExactly(value, PADDLE_KEYS)) return false;
  const input = pongInputOf(value['input']);
  const half = config.paddleHeight / 2;
  return (
    finiteIn(value['y'], half, config.height - half) &&
    input !== null &&
    input.kind !== 'serve' &&
    count(value['inputTick'])
  );
}

function isBall(value: unknown, config: PongConfig): value is PongBall {
  if (!hasExactly(value, BALL_KEYS)) return false;
  const r = config.ballRadius;
  return (
    finiteIn(value['x'], -r, config.width + r) &&
    finiteIn(value['y'], r, config.height - r) &&
    finiteIn(value['vx'], -Infinity, Infinity) &&
    finiteIn(value['vy'], -Infinity, Infinity)
  );
}

function hasScalars(value: Fields, config: PongConfig): boolean {
  const phase = value['phase'];
  return (
    count(value['targetScore'], 99) &&
    Number(value['targetScore']) >= 1 &&
    (phase === 'countdown' || phase === 'playing' || phase === 'completed') &&
    count(value['countdown'], config.countdownTicks) &&
    isSide(value['servingToward']) &&
    (value['winner'] === null || isSide(value['winner']))
  );
}

function hasPaddles(value: unknown, config: PongConfig): boolean {
  return (
    hasExactly(value, SIDE_KEYS) &&
    isPaddle(value['left'], config) &&
    isPaddle(value['right'], config)
  );
}

function hasTallies(value: Fields): boolean {
  const score = value['score'];
  const feedback = value['feedback'];
  return (
    hasExactly(score, SIDE_KEYS) &&
    count(score['left'], 104) &&
    count(score['right'], 104) &&
    hasExactly(feedback, FEEDBACK_KEYS) &&
    FEEDBACK_KEYS.every((key) => count(feedback[key]))
  );
}

const EXTENDED_KEYS = [...STATE_KEYS, 'variant'];
const VARIANT_KEYS = ['scoring', 'spin', 'curve', 'rally', 'best'];
function hasVariant(value: unknown): value is Fields {
  if (!hasExactly(value, EXTENDED_KEYS)) return false;
  const variant = value['variant'];
  if (!hasExactly(variant, VARIANT_KEYS)) return false;
  return validMode(variant) && validFlight(variant, value['phase']);
}

function validMode({ spin, scoring }: Fields): boolean {
  return (
    typeof spin === 'boolean' &&
    (scoring === 'rally' ||
      scoring === 'deuce' ||
      (scoring === 'classic' && spin))
  );
}

function validFlight(
  { curve, spin, best, rally }: Fields,
  phase: unknown
): boolean {
  return (
    finiteIn(curve, -1, 1) &&
    (curve === 0 || (spin === true && phase === 'playing')) &&
    count(best) &&
    count(rally, Number(best))
  );
}

export function isPongStateShape(
  value: unknown,
  config: PongConfig
): value is PongState {
  return (
    (hasExactly(value, STATE_KEYS) || hasVariant(value)) &&
    hasScalars(value, config) &&
    hasPaddles(value['paddles'], config) &&
    isBall(value['ball'], config) &&
    hasTallies(value)
  );
}
