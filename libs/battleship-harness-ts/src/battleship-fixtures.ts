import { present } from '@pkgs/assert-root-shared-ts/present';
export const BLUE_FLEET =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';
export const RED_FLEET =
  'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@f8h;destroyer@f10h';

const BLUE_SHOTS = [
  'f2',
  'g2',
  'h2',
  'i2',
  'j2',
  'f4',
  'g4',
  'h4',
  'i4',
  'f6',
  'g6',
  'h6',
  'f8',
  'g8',
  'h8',
  'f10',
  'g10',
] as const;
const RED_SHOTS = [
  'a2',
  'b2',
  'c2',
  'd2',
  'e2',
  'f2',
  'g2',
  'h2',
  'i2',
  'j2',
  'a4',
  'b4',
  'c4',
  'd4',
  'e4',
  'f4',
] as const;

const SINKS: Readonly<Record<string, string>> = {
  j2: 'carrier',
  i4: 'battleship',
  h6: 'cruiser',
  h8: 'submarine',
  g10: 'destroyer',
};

export const BLUE_VICTORY: readonly string[] = BLUE_SHOTS.flatMap((shot, i) =>
  i < RED_SHOTS.length ? [shot, present(RED_SHOTS[i], 'RED_SHOTS[i]')] : [shot]
);

const label = (cell: string, outcome: string) =>
  `${cell.toUpperCase()} ${outcome}`;

export const BLUE_VICTORY_LABELS: readonly string[] = BLUE_SHOTS.flatMap(
  (shot, i) => {
    const blue =
      SINKS[shot] === undefined
        ? label(shot, 'hit')
        : `${shot.toUpperCase()} sunk`;
    return i < RED_SHOTS.length
      ? [blue, label(present(RED_SHOTS[i], 'RED_SHOTS[i]'), 'miss')]
      : [blue];
  }
);

export const BLUE_SHIP_CELLS = {
  carrier: ['a1', 'b1', 'c1', 'd1', 'e1'],
  battleship: ['a3', 'b3', 'c3', 'd3'],
  cruiser: ['a5', 'b5', 'c5'],
  submarine: ['a7', 'b7', 'c7'],
  destroyer: ['a9', 'b9'],
} as const;
export const RED_SHIP_CELLS = {
  carrier: ['f2', 'g2', 'h2', 'i2', 'j2'],
  battleship: ['f4', 'g4', 'h4', 'i4'],
  cruiser: ['f6', 'g6', 'h6'],
  submarine: ['f8', 'g8', 'h8'],
  destroyer: ['f10', 'g10'],
} as const;

export const RED_FLEET_DESTROYER_C3 =
  'fleet:carrier@f2h;battleship@f4h;cruiser@f6h;submarine@a8h;destroyer@c3v';

export const BLUE_FOUR_SHIPS = [
  { ship: 'carrier', bow: 'a1', orientation: 'h' },
  { ship: 'battleship', bow: 'a3', orientation: 'h' },
  { ship: 'cruiser', bow: 'a5', orientation: 'h' },
  { ship: 'submarine', bow: 'a7', orientation: 'h' },
] as const;

export function answeredShots(shots: readonly string[]): readonly string[] {
  if (shots.length > RED_SHOTS.length)
    throw new Error('More shots than known replies');
  return shots.flatMap((shot, i) => [
    shot,
    present(RED_SHOTS[i], 'RED_SHOTS[i]'),
  ]);
}

export const SIDE_NAMES = { white: 'Blue fleet', black: 'Red fleet' } as const;

export const SHIP_LENGTHS = {
  carrier: 5,
  battleship: 4,
  cruiser: 3,
  submarine: 3,
  destroyer: 2,
} as const;

export const VERTICAL_FLEET =
  'fleet:carrier@j1v;battleship@h1v;cruiser@f1v;submarine@d1v;destroyer@b1v';
