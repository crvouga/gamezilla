import type { PieceCode } from '@pkgs/chess-board-core-shared-ts/types';
import {
  carvedKnight,
  crownedKing,
  type Figure,
  figureInk,
  figurePaper,
  figureStroke,
  figureViewBox,
} from '@pkgs/game-ui-client-ts/checkered-art';

const figures: Record<PieceCode[1], Figure> = {
  k: crownedKing,
  n: carvedKnight,
  p: {
    body: 'M19 25A8.5 8.5 0 1 1 29 25L30 28H28Q28 33 35 37V42H13V37Q20 33 20 28H18Z',
    cuts: 'M20 27H28M16 37H32',
  },
  r: {
    body: 'M9 8H16V14H21V8H27V14H32V8H39V20L33 24V34L37 38V42H11V38L15 34V24L9 20Z',
    cuts: 'M12 20H36M16 25H32M15 35H33',
  },
  b: {
    body: 'M24 5Q30 10 33 15L24 24L35 18Q41 27 30 31L32 35L38 38V42H10V38L16 35L18 31C6 26 13 15 24 5Z',
    cuts: 'M18 31H30M16 36H32',
  },
  q: {
    body: 'M8 13L18 22L16 9L24 19L32 9L30 22L40 13L34 32V36L38 39V42H10V39L14 36V32Z',
    cuts: 'M14 30Q24 27 34 30M15 35H33',
  },
};

const backgrounds = new Map<PieceCode, string>();

/** One decoded image per role and side, shared by every board and ghost. */
export function figureBackground(code: PieceCode): string {
  const cached = backgrounds.get(code);
  if (cached !== undefined) return cached;
  const shape = figures[code[1] ?? ''];
  if (!shape) return 'none';
  const white = code.startsWith('w');
  const fill = white ? figurePaper : figureInk;
  const edge = white ? figureInk : figurePaper;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${figureViewBox}" stroke="${edge}" stroke-width="${figureStroke}" stroke-linejoin="round" stroke-linecap="round"><path fill="${fill}" d="${shape.body}"/><path fill="none" d="${shape.cuts}"/></svg>`;
  const image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  backgrounds.set(code, image);
  return image;
}
