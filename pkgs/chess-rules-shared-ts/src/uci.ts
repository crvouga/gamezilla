export type Promotion = 'q' | 'r' | 'b' | 'n';

export type UciMove = {
  readonly from: string;
  readonly to: string;
  readonly promotion?: Promotion;
};

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export function isPromotion(value: string | undefined): value is Promotion {
  return value === 'q' || value === 'r' || value === 'b' || value === 'n';
}

export function parseUci(uci: string): UciMove | null {
  const match = UCI_RE.exec(uci.trim().toLowerCase());
  if (match === null) return null;
  const from = match[1];
  const to = match[2];
  const promotion = match[3];
  if (from === undefined || to === undefined || from === to) return null;
  if (promotion === undefined) return { from, to };
  return isPromotion(promotion) ? { from, to, promotion } : null;
}

export function formatUci(move: UciMove): string {
  return move.from + move.to + (move.promotion ?? '');
}

export function tokenizeUciLine(moves: string): readonly string[] {
  return moves
    .trim()
    .split(/\s+/)
    .map((s) => s.toLowerCase())
    .filter((s) => s.length > 0);
}
