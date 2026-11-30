import type { ColorTokens } from './colors-types';
import { readGroup, readNumber, readPx } from './design-tokens';
import {
  font,
  opacity as opacityTokens,
  radius,
  space,
} from './design-tokens.json';

export const spacing = readGroup({ space }, space.scale, readPx);

export const spacingScale = (n: number): number => n * spacing[1];

export type SpacingKey = keyof typeof spacing;

export const spaceSize = readGroup({ space }, space.size, readPx);

export const fontSize = readGroup({ font }, font.size, readPx);

export const lineHeight = readGroup({ font }, font.lineHeight, readNumber);

export const fontLeading = readGroup({ font }, font.leading, readPx);

export const fontWeight = readGroup({ font }, font.weight, readNumber);

export const borderRadius = readGroup({ radius }, radius.scale, readPx);

export const radiusRole = readGroup({ radius }, radius.role, readPx);

export const spaceRole = readGroup({ space }, space.role, readPx);

export const opacity = readGroup({}, opacityTokens, readNumber);

export type BorderRadiusKey = keyof typeof borderRadius;

export type ElevationLevel = 0 | 1 | 2 | 3 | 4 | 5;

export type ElevationStyle = {
  backgroundColor?: string;
};

export function makeElevation(
  colors: Pick<ColorTokens, 'surface' | 'surfaceElevated' | 'surfaceOverlay'>
): (level: ElevationLevel) => ElevationStyle {
  return (level) => {
    if (level === 0) return {};
    if (level <= 2) return { backgroundColor: colors.surface };
    if (level <= 4) return { backgroundColor: colors.surfaceElevated };
    return { backgroundColor: colors.surfaceOverlay };
  };
}
