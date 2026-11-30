/**
 * Two faces. The stacks are read from `design-tokens.json`.
 *
 * - `sans` is Nunito Sans (400, 600, 700): copy, labels, small keys and every
 *   number (its figures are tabular), falling back to the system face while
 *   it loads.
 * - `display` is Fredoka 600: display, titles and key labels at 18px and up
 *   (and the 16px key label).
 * - `mono` is for code and identifiers only, never for numbers or labels.
 *
 * Emitted as `--ui-font-*` in `tokens.css`.
 */

import { readFontStack, readGroup } from './design-tokens';
import { font } from './design-tokens.json';

export type FontStacks = {
  sans: string;
  display: string;
  mono: string;
};

export const fonts: FontStacks = readGroup({}, font.family, readFontStack);
