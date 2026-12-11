export const MOVE_FLAG = {
  none: 0,
  enPassant: 1,
  castle: 2,
  double: 3,
} as const;

export function encodeMove(
  from: number,
  to: number,
  promotion = 0,
  flag = 0
): number {
  return from | (to << 7) | (promotion << 14) | (flag << 17);
}

export const moveFrom = (move: number): number => move & 127;
export const moveTo = (move: number): number => (move >> 7) & 127;
export const movePromotion = (move: number): number => (move >> 14) & 7;
export const moveFlag = (move: number): number => move >> 17;

const FILES = 'abcdefgh';
const LETTERS = ' pnbrqk';

export function squareName(square: number): string {
  return `${FILES[square & 7] ?? ''}${(square >> 4) + 1}`;
}

export function squareAt(name: string): number {
  const file = FILES.indexOf(name[0] ?? '');
  return (Number(name[1]) - 1) * 16 + file;
}

export function moveUci(move: number): string {
  const promotion = movePromotion(move);
  return `${squareName(moveFrom(move))}${squareName(moveTo(move))}${
    promotion === 0 ? '' : (LETTERS[promotion] ?? '')
  }`;
}
