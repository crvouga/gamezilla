import type { Chess, Color } from 'chess.js';

export function canCheckmate(chess: Chess, color: Color): boolean {
  const material = chess
    .board()
    .flat()
    .filter((piece) => piece !== null)
    .filter(({ type }) => type !== 'k');
  const own = material.filter((piece) => piece.color === color);
  if (own.length === 0) return false;
  if (own.some(({ type }) => type === 'p' || type === 'r' || type === 'q'))
    return true;
  if (own.some(({ type }) => type === 'n')) {
    const opponentHasNonQueen = material.some(
      (piece) => piece.color !== color && piece.type !== 'q'
    );
    return own.length > 1 || opponentHasNonQueen;
  }

  const bishopSquareColors = new Set(
    material
      .filter(({ type }) => type === 'b')
      .map(({ square }) => chess.squareColor(square))
  );
  const boardHasPawnOrKnight = material.some(
    ({ type }) => type === 'p' || type === 'n'
  );
  return bishopSquareColors.size > 1 || boardHasPawnOrKnight;
}
