import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { isSquare } from './squares';
import { hangingPieces, knightForks } from './tactics';

export type ForkTarget = {
  readonly piece: PieceSymbol;
  readonly square: Square;
};

export type MoveFact =
  | { readonly kind: 'mates' }
  | { readonly kind: 'missed mate'; readonly moves: number }
  | { readonly kind: 'allowed mate'; readonly moves: number }
  | {
      readonly kind: 'loses piece' | 'missed capture' | 'wins piece';
      readonly piece: PieceSymbol;
      readonly square: Square;
      readonly unguarded: boolean;
    }
  | {
      readonly kind: 'forks' | 'missed fork';
      readonly square: Square;
      readonly targets: readonly ForkTarget[];
    }
  | { readonly kind: 'sacrifices'; readonly piece: PieceSymbol }
  | { readonly kind: 'promotes' | 'castles' | 'checks' | 'centre' }
  | {
      readonly kind: 'trades' | 'develops';
      readonly piece: PieceSymbol;
    };

const WORTH: Readonly<Record<PieceSymbol, number>> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const CENTRE: ReadonlySet<string> = new Set(['d4', 'e4', 'd5', 'e5']);

function playedIn(
  fen: string,
  uci: string
): { chess: Chess; move: Move } | null {
  const chess = new Chess(fen);
  try {
    const move = chess.move(uci);
    return { chess, move };
  } catch {
    return null;
  }
}

export function gainfulCapture(
  fen: string,
  uci: string
): { piece: PieceSymbol; square: Square; unguarded: boolean } | null {
  const played = playedIn(fen, uci);
  const captured = played?.move.captured;
  if (played === null || captured === undefined) return null;
  const unguarded = hangingPieces(fen).some((piece) => piece.capture === uci);
  const square = played.move.isEnPassant()
    ? `${played.move.to[0]}${played.move.from[1]}`
    : played.move.to;
  if (!isSquare(square)) return null;
  const gain = WORTH[captured] - (unguarded ? 0 : WORTH[played.move.piece]);
  return gain >= (unguarded ? 1 : 2)
    ? { piece: captured, square, unguarded }
    : null;
}

function cheapestTaker(chess: Chess, square: Square): number | null {
  const takers = chess
    .moves({ verbose: true })
    .filter((reply) => reply.to === square && reply.isCapture())
    .map((reply) => WORTH[reply.piece]);
  return takers.length === 0 ? null : Math.min(...takers);
}

export function sacrificedPiece(
  before: string,
  uci: string
): PieceSymbol | null {
  const played = playedIn(before, uci);
  if (played === null || played.move.promotion !== undefined) return null;
  const { chess, move } = played;
  const taker = cheapestTaker(chess, move.to);
  if (taker === null || move.piece === 'k') return null;
  const defended = !hangingPieces(chess.fen()).some(
    (piece) => piece.square === move.to
  );
  const won = move.captured === undefined ? 0 : WORTH[move.captured];
  const cost = WORTH[move.piece] - won - (defended ? taker : 0);
  return cost >= 2 ? move.piece : null;
}

export type JudgedMove = {
  readonly before: string;
  readonly after: string;
  readonly uci: string;
  readonly best: string;
  readonly reply: string;
  readonly mateBefore: number | null;
  readonly mateAfter: number | null;
};

function fork(
  fen: string,
  uci: string,
  kind: 'forks' | 'missed fork'
): MoveFact | null {
  const found = knightForks(fen).find((candidate) => candidate.move === uci);
  if (found === undefined) return null;
  return { kind, square: found.square, targets: found.targets };
}

function mateFact(judged: JudgedMove): MoveFact | null {
  const { mateBefore, mateAfter } = judged;
  if (mateBefore !== null && mateBefore > 0 && !((mateAfter ?? 0) > 0))
    return { kind: 'missed mate', moves: mateBefore };
  if (mateAfter !== null && mateAfter < 0 && !((mateBefore ?? 0) < 0))
    return { kind: 'allowed mate', moves: -mateAfter };
  return null;
}

export function faultsOf(judged: JudgedMove): readonly MoveFact[] {
  const loss =
    judged.reply === '' ? null : gainfulCapture(judged.after, judged.reply);
  const chance = gainfulCapture(judged.before, judged.best);
  const missed: MoveFact | null =
    chance === null || chance.square === judged.uci.slice(2, 4)
      ? null
      : { kind: 'missed capture', ...chance };
  const lost: MoveFact | null =
    loss === null ? null : { kind: 'loses piece', ...loss };
  const costlier =
    loss !== null &&
    (chance === null || WORTH[loss.piece] > WORTH[chance.piece]);
  const facts: readonly (MoveFact | null)[] = [
    mateFact(judged),
    ...(costlier ? [lost, missed] : [missed, lost]),
    fork(judged.before, judged.best, 'missed fork'),
  ];
  return facts.filter((fact) => fact !== null);
}

function develops(move: Move): boolean {
  const home = move.color === 'w' ? '1' : '8';
  return 'nb'.includes(move.piece) && move.from[1] === home;
}

function quietMerits(move: Move): readonly (MoveFact | null)[] {
  const castled = move.isKingsideCastle() || move.isQueensideCastle();
  return [
    castled ? { kind: 'castles' } : null,
    move.san.endsWith('+') ? { kind: 'checks' } : null,
    move.captured === undefined
      ? null
      : { kind: 'trades', piece: move.captured },
    develops(move) ? { kind: 'develops', piece: move.piece } : null,
    move.piece === 'p' && CENTRE.has(move.to) ? { kind: 'centre' } : null,
  ];
}

export function meritsOf(
  judged: Pick<JudgedMove, 'before' | 'uci'>
): readonly MoveFact[] {
  const played = playedIn(judged.before, judged.uci);
  if (played === null) return [];
  const { move } = played;
  const won = gainfulCapture(judged.before, judged.uci);
  const offered = sacrificedPiece(judged.before, judged.uci);
  const facts: readonly (MoveFact | null)[] = [
    move.san.endsWith('#') ? { kind: 'mates' } : null,
    offered === null ? null : { kind: 'sacrifices', piece: offered },
    move.promotion === undefined ? null : { kind: 'promotes' },
    fork(judged.before, judged.uci, 'forks'),
    won === null ? null : { kind: 'wins piece', ...won },
    ...quietMerits(move),
  ];
  return facts.filter((fact) => fact !== null);
}
