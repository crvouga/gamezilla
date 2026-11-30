export const CHESS_MOVE_NOTATIONS = ['san', 'figurine'] as const;

export type ChessMoveNotation = (typeof CHESS_MOVE_NOTATIONS)[number];

export const DEFAULT_CHESS_MOVE_NOTATION: ChessMoveNotation = 'san';

export function chessMoveNotationOf(value: string): ChessMoveNotation {
  return isChessMoveNotation(value) ? value : DEFAULT_CHESS_MOVE_NOTATION;
}

export function isChessMoveNotation(
  value: unknown
): value is ChessMoveNotation {
  return value === 'san' || value === 'figurine';
}

const PIECE_GLYPH: Readonly<Record<string, string>> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
};

function glyphOf(letter: string | undefined): string | null {
  if (letter === undefined) return null;
  return PIECE_GLYPH[letter] ?? null;
}

function figurinePromotion(san: string): string {
  return san.replace(/=([KQRBN])/g, (match, letter: string) => {
    const glyph = glyphOf(letter);
    return glyph === null ? match : `=${glyph}`;
  });
}

export function formatSanNotation(
  san: string,
  notation: ChessMoveNotation
): string {
  if (notation === 'san') return san;
  if (san.length === 0) return san;
  if (san.startsWith('O-O')) return san;
  const lead = glyphOf(san[0]);
  const body = lead === null ? san : `${lead}${san.slice(1)}`;
  return figurinePromotion(body);
}

export function chessMoveNumber(
  before: string,
  plyIndex: number
): string | null {
  const fields = before.split(' ');
  const moveNumber = Number(fields[5] ?? '1');
  if (fields[1] === 'w') return `${String(moveNumber)}.`;
  return plyIndex === 0 ? `${String(moveNumber)}...` : null;
}
