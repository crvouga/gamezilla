import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { ChessReader } from './chess-reader';
import { type MoveFact, meritsOf } from './move-facts';
import { hangingPieces } from './tactics';

export type ChessSuggestion = {
  readonly uci: string;
  readonly san: string;
  readonly piece: PieceSymbol;
  readonly from: Square;
  readonly mate: number | null;
  readonly merits: readonly MoveFact[];
};

const SUGGESTION_NODES = 40_000;

export function suggestChessMove(fen: string): ChessSuggestion | null {
  const chess = new Chess(fen);
  if (chess.isGameOver()) return null;
  const reading = new ChessReader(SUGGESTION_NODES).read(fen);
  if (reading === null || reading.best === '') return null;
  const move = chess.move(reading.best);
  return {
    uci: reading.best,
    san: move.san,
    piece: move.piece,
    from: move.from,
    mate: reading.mate !== null && reading.mate > 0 ? reading.mate : null,
    merits: meritsOf({ before: fen, uci: reading.best }),
  };
}

const WORST_FIRST: readonly PieceSymbol[] = ['q', 'r', 'b', 'n'];

export function loosePieceOfMover(
  fen: string
): { readonly piece: PieceSymbol; readonly square: Square } | null {
  if (new Chess(fen).inCheck()) return null;
  const [board = '', turn = 'w', castling = '-'] = fen.split(' ');
  const passed = `${board} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`;
  const loose = hangingPieces(passed);
  for (const kind of WORST_FIRST) {
    const found = loose.find(({ piece }) => piece === kind);
    if (found !== undefined)
      return { piece: found.piece, square: found.square };
  }
  return null;
}
