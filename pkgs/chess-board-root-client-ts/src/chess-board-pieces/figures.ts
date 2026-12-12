import type {
  PieceCode,
  PieceType,
} from '@pkgs/chess-board-core-shared-ts/types';
import {
  carvedKnight,
  crownedKing,
  type Figure,
  figureInk,
  figurePaper,
  figureStroke,
  figureViewBox,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';

const figures: Record<PieceType, Figure> = {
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
    body: 'M7 14L16 22L14 10L21 18L24 5L27 18L34 10L32 22L41 14L34 32V36L38 39V42H10V39L14 36V32Z',
    cuts: 'M14 30Q24 27 34 30M15 35H33',
  },
};

function sprite(shape: Figure, white: boolean): string {
  const fill = white ? figurePaper : figureInk;
  const edge = white ? figureInk : figurePaper;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${figureViewBox}" stroke="${edge}" stroke-width="${figureStroke}" stroke-linejoin="round" stroke-linecap="round"><path fill="${fill}" d="${shape.body}"/><path fill="none" d="${shape.cuts}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const backgrounds: Record<PieceCode, string> = {
  wp: sprite(figures.p, true),
  wn: sprite(figures.n, true),
  wb: sprite(figures.b, true),
  wr: sprite(figures.r, true),
  wq: sprite(figures.q, true),
  wk: sprite(figures.k, true),
  bp: sprite(figures.p, false),
  bn: sprite(figures.n, false),
  bb: sprite(figures.b, false),
  br: sprite(figures.r, false),
  bq: sprite(figures.q, false),
  bk: sprite(figures.k, false),
};

export function figureBackground(code: PieceCode): string {
  return backgrounds[code];
}
