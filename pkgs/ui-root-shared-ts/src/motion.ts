import { readCubicBezier, readGroup, readMs } from './design-tokens';
import designTokens from './design-tokens.json' with { type: 'json' };

const { motion: motionTokens } = designTokens;

export const duration = readGroup({}, motionTokens.duration, readMs);

export type DurationKey = keyof typeof duration;

export const easing = readGroup({}, motionTokens.easing, readCubicBezier);

export type EasingKey = keyof typeof easing;
