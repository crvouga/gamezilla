import tokens from './design-tokens.json' with { type: 'json' };
import { readGroup, readNumber, readPx } from './design-tokens.ts';

export const spacing = readGroup(
  { space: tokens.space },
  tokens.space.scale,
  readPx
);

export const spacingScale = (n: number): number => n * spacing[1];

export type SpacingKey = keyof typeof spacing;

export const spaceSize = readGroup(
  { space: tokens.space },
  tokens.space.size,
  readPx
);

export const fontSize = readGroup(
  { font: tokens.font },
  tokens.font.size,
  readPx
);

export const lineHeight = readGroup(
  { font: tokens.font },
  tokens.font.lineHeight,
  readNumber
);

export const fontLeading = readGroup(
  { font: tokens.font },
  tokens.font.leading,
  readPx
);

export const fontWeight = readGroup(
  { font: tokens.font },
  tokens.font.weight,
  readNumber
);

export const borderRadius = readGroup(
  { radius: tokens.radius },
  tokens.radius.scale,
  readPx
);

export const radiusRole = readGroup(
  { radius: tokens.radius },
  tokens.radius.role,
  readPx
);

export const spaceRole = readGroup(
  { space: tokens.space },
  tokens.space.role,
  readPx
);

export const opacity = readGroup({}, tokens.opacity, readNumber);

export type BorderRadiusKey = keyof typeof borderRadius;
