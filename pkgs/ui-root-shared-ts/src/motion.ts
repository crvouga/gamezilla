import { readCubicBezier, readGroup, readMs } from './design-tokens';
import { motion as motionTokens } from './design-tokens.json';

export const duration = readGroup({}, motionTokens.duration, readMs);

export type DurationKey = keyof typeof duration;

export const easing = readGroup({}, motionTokens.easing, readCubicBezier);

export type EasingKey = keyof typeof easing;

export const motion = { duration, easing } as const;

export type MotionTokens = typeof motion;
