import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';

// SVG background images live outside the document's CSS cascade. Use the
// same opaque, scheme-independent inks for the inline miniature and sprites.
export const figurePaper = COLOR_PALETTES.dark.boardCardFace;
export const figureInk = COLOR_PALETTES.dark.boardCardInk;
export const figureViewBox = '0 0 48 48';
export const figureStroke = 2;

export type Figure = { readonly body: string; readonly cuts: string };

export const crownedKing: Figure = {
  body: 'M21 4H27V9H32V14H27V19C36 11 45 20 39 28L34 34V37L37 40V42H11V40L14 37V34L9 28C3 20 12 11 21 19V14H16V9H21Z',
  cuts: 'M14 32Q24 29 34 32M15 37H33M24 20V26',
};

export const carvedKnight: Figure = {
  body: 'M10 42V38L13 35Q14 30 22 25L24 20L14 26L7 23L8 19L17 10L18 4L24 9L29 6L30 11Q40 16 38 35L40 39V42Z',
  cuts: 'M17 16L19 15M28 14Q35 20 33 31M14 36H36',
};
