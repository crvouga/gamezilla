import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export const RULESET = {
  id: 'r1',
  rackSize: 7,
  sevenTileBonus: 50,
  scorelessTurnLimit: 6,
  exchangeMinimumBag: 7,
} as const;

export const WORD_TILES_SEATS = ['white', 'black', 'red', 'blue'] as const;
export type WordTilesSeatCount = 2 | 3 | 4;

export const WORD_TILES_IDS: Readonly<Record<WordTilesSeatCount, string>> = {
  2: 'word-tiles',
  3: 'word-tiles-3',
  4: 'word-tiles-4',
};

export const WORD_TILES_FAMILY = 'word-tiles';

export function seatSides(seats: WordTilesSeatCount): readonly GameSide[] {
  return WORD_TILES_SEATS.slice(0, seats);
}

export function seatOf(side: GameSide, seats: number): number | null {
  const index = WORD_TILES_SEATS.indexOf(
    side as (typeof WORD_TILES_SEATS)[number]
  );
  return index === -1 || index >= seats ? null : index;
}

export function sideOf(seat: number): GameSide {
  const side = WORD_TILES_SEATS[seat];
  if (side === undefined) throw new Error(`no seat ${seat}`);
  return side;
}
