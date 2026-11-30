import type { Rgb } from './types';
import { clamp01 } from './types';

function linearizeChannel(channel: number): number {
  const s = clamp01(channel);
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(c: Rgb): number {
  return (
    0.2126 * linearizeChannel(c.r) +
    0.7152 * linearizeChannel(c.g) +
    0.0722 * linearizeChannel(c.b)
  );
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
