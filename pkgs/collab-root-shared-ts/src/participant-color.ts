import { hslToRgb } from '@pkgs/colors-shared-ts/convert';
import type { Hsla, Rgb } from '@pkgs/colors-shared-ts/types';
import { hsla } from '@pkgs/colors-shared-ts/types';

export const PARTICIPANT_COLOR_PALETTE: readonly Hsla[] = [
  hsla(210, 0.72, 0.52, 1),
  hsla(14, 0.78, 0.52, 1),
  hsla(152, 0.55, 0.4, 1),
  hsla(330, 0.65, 0.52, 1),
  hsla(45, 0.85, 0.48, 1),
  hsla(265, 0.55, 0.58, 1),
  hsla(185, 0.65, 0.42, 1),
  hsla(0, 0.7, 0.52, 1),
] as const;

export type ParticipantColor = {
  readonly css: string;
  readonly hsla: Hsla;
  readonly rgb: Rgb;
  readonly paletteIndex: number;
};

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function toCss(c: Hsla): string {
  const s = Math.round(c.s * 100);
  const l = Math.round(c.l * 100);
  if (c.a >= 1) return `hsl(${Math.round(c.h)} ${s}% ${l}%)`;
  return `hsl(${Math.round(c.h)} ${s}% ${l}% / ${c.a})`;
}

function colorAt(index: number): ParticipantColor {
  const paletteIndex =
    ((index % PARTICIPANT_COLOR_PALETTE.length) +
      PARTICIPANT_COLOR_PALETTE.length) %
    PARTICIPANT_COLOR_PALETTE.length;
  const c = PARTICIPANT_COLOR_PALETTE[paletteIndex]!;
  return {
    css: toCss(c),
    hsla: c,
    rgb: hslToRgb(c),
    paletteIndex,
  };
}

export function resolveParticipantColor(key: string): ParticipantColor {
  return colorAt(hashKey(key));
}

export function assignParticipantColors(
  keys: readonly string[]
): ReadonlyMap<string, ParticipantColor> {
  const unique = [...new Set(keys)].sort();
  const used = new Set<number>();
  const out = new Map<string, ParticipantColor>();
  for (const key of unique) {
    const preferred = hashKey(key) % PARTICIPANT_COLOR_PALETTE.length;
    let idx = preferred;
    if (used.has(idx) && used.size < PARTICIPANT_COLOR_PALETTE.length) {
      for (let step = 1; step < PARTICIPANT_COLOR_PALETTE.length; step++) {
        const candidate = (preferred + step) % PARTICIPANT_COLOR_PALETTE.length;
        if (!used.has(candidate)) {
          idx = candidate;
          break;
        }
      }
    }
    used.add(idx);
    out.set(key, colorAt(idx));
  }
  return out;
}
