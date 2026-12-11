import { isSquare } from '@pkgs/chess-rules-shared-ts/squares';
import { hangingPieces } from '@pkgs/chess-rules-shared-ts/tactics';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { playedOn, PIECE_WORTH as WORTH } from './board-view';
import { type Lapse, lapseOf } from './lapses';
import { forkBy, type Motif, motifsOf } from './motifs';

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
  | Motif
  | Lapse
  | (Omit<Extract<Motif, { kind: 'forks' }>, 'kind'> & {
      readonly kind: 'missed fork';
    })
  | { readonly kind: 'sacrifices'; readonly piece: PieceSymbol }
  | { readonly kind: 'promotes' | 'castles' | 'checks' | 'centre' }
  | {
      readonly kind: 'trades' | 'develops';
      readonly piece: PieceSymbol;
    };

const CENTRE: ReadonlySet<string> = new Set(['d4', 'e4', 'd5', 'e5']);

export function gainfulCapture(
  fen: string,
  uci: string
): { piece: PieceSymbol; square: Square; unguarded: boolean } | null {
  const played = playedOn(fen, uci);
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
  const played = playedOn(before, uci);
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

function missedFork(judged: JudgedMove): MoveFact | null {
  const found = playedOn(judged.before, judged.best);
  if (found === null) return null;
  const fork = forkBy(found.chess, found.move.to);
  return fork === null ? null : { ...fork, kind: 'missed fork' };
}

function lapse(judged: JudgedMove): MoveFact | null {
  const played = playedOn(judged.before, judged.uci);
  return played === null
    ? null
    : lapseOf(judged.before, played.move, played.chess);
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
    missedFork(judged),
    lapse(judged),
  ];
  return facts.filter((fact) => fact !== null);
}

const HOMES: Readonly<Record<string, string>> = { n: 'bg', b: 'cf' };

function develops(move: Move): boolean {
  const home = move.color === 'w' ? '1' : '8';
  const files = HOMES[move.piece] ?? '';
  return move.from[1] === home && files.includes(move.from.charAt(0));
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
  const played = playedOn(judged.before, judged.uci);
  if (played === null) return [];
  const { chess: after, move } = played;
  const before = new Chess(judged.before);
  const won = gainfulCapture(judged.before, judged.uci);
  const offered = sacrificedPiece(judged.before, judged.uci);
  const facts: readonly (MoveFact | null)[] = [
    move.san.endsWith('#') ? { kind: 'mates' } : null,
    offered === null ? null : { kind: 'sacrifices', piece: offered },
    move.promotion === undefined ? null : { kind: 'promotes' },
    won === null || won.piece === 'p' ? null : { kind: 'wins piece', ...won },
    ...motifsOf({ before, after, move }),
    won?.piece === 'p' ? { kind: 'wins piece', ...won } : null,
    ...quietMerits(move),
  ];
  return facts.filter((fact) => fact !== null);
}
