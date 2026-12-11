import type { MoveGrade } from '@pkgs/turn-game-shared-ts/game-coach';
import { Chess } from 'chess.js';
import { ChessReader, type Reading, shareOf } from './chess-reader';
import {
  faultsOf,
  type JudgedMove,
  type MoveFact,
  meritsOf,
  sacrificedPiece,
} from './move-facts';
import { inBook, openingName } from './openings';
import { finished, type Slices } from './slices';

export type ChessReviewMove = {
  readonly uci: string;
  readonly san: string;
  readonly before: string;
  readonly after: string;
};

export type ChessVerdict = {
  readonly side: 'white' | 'black';
  readonly grade: MoveGrade;
  readonly whiteShare: number;
  readonly shareBefore: number;
  readonly shareAfter: number;
  readonly retakes: boolean;
  readonly opening: string | null;
  readonly score: string;
  readonly accuracy: number;
  readonly better: {
    readonly uci: string;
    readonly san: string;
    readonly merits: readonly MoveFact[];
  } | null;
  readonly faults: readonly MoveFact[];
  readonly merits: readonly MoveFact[];
};

export function moveAccuracy(lost: number): number {
  const value = 103.1668 * Math.exp(-0.043_54 * lost * 100) - 3.1669;
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

function writtenScore(share: number, reading: Reading, white: boolean): string {
  if (reading.mate !== null) return `M${Math.abs(reading.mate)}`;
  if (reading.score < -20_000) return white ? '0–1' : '1–0';
  const pawns = (white ? reading.score : -reading.score) / 100;
  const shown = pawns.toFixed(1);
  return share >= 0.5 && pawns > 0 ? `+${shown}` : shown;
}

type Judgement = {
  readonly lost: number;
  readonly shareBefore: number;
  readonly shareAfter: number;
  readonly secondShare: number | null;
  readonly opponentErred: boolean;
  readonly onlyMove: boolean;
  readonly book: boolean;
  readonly playedBest: boolean;
  readonly sacrifice: boolean;
  readonly recapture: boolean;
};

const GREAT_GAP = 0.12;
const PUNISH_SHARE = 0.1;

function isOpen(judgement: Judgement): boolean {
  return judgement.shareBefore <= 0.97 && judgement.shareAfter >= 0.4;
}

function standsAlone(judgement: Judgement): boolean {
  const second = judgement.secondShare ?? judgement.shareAfter;
  return !judgement.recapture && judgement.shareAfter - second >= GREAT_GAP;
}

function praise(judgement: Judgement): MoveGrade {
  const precise = judgement.lost < 0.02;
  const open = isOpen(judgement);
  if (judgement.sacrifice && open && precise) return 'brilliant';
  if (!judgement.playedBest) return precise ? 'excellent' : 'good';
  return open && standsAlone(judgement) ? 'great' : 'best';
}

function criticism(judgement: Judgement): MoveGrade {
  const { lost } = judgement;
  if (
    lost >= PUNISH_SHARE &&
    judgement.opponentErred &&
    judgement.shareAfter >= 0.45
  )
    return 'miss';
  if (lost >= 0.2) return 'blunder';
  return lost >= 0.1 ? 'mistake' : 'inaccuracy';
}

function gradeOf(judgement: Judgement): MoveGrade {
  if (judgement.book && judgement.lost < 0.1) return 'book';
  if (judgement.onlyMove) return 'forced';
  return judgement.lost < 0.05 ? praise(judgement) : criticism(judgement);
}

function betterMove(
  before: string,
  best: string,
  played: boolean
): ChessVerdict['better'] {
  if (played || best === '') return null;
  return {
    uci: best,
    san: new Chess(before).move(best).san,
    merits: meritsOf({ before, uci: best }),
  };
}

type Weighed = {
  readonly move: ChessReviewMove;
  readonly before: Reading;
  readonly after: Reading;
  readonly lastLost: number;
  readonly lastTo: string;
  readonly book: boolean;
  readonly opening: string | null;
};

function* secondShare(
  reader: ChessReader,
  weighed: Weighed
): Slices<number | null> {
  const second = yield* reader.reading(weighed.move.before, weighed.before.raw);
  return second === null ? null : shareOf(second);
}

function* weigh(reader: ChessReader, weighed: Weighed): Slices<Judgement> {
  const { move, before, after } = weighed;
  const playedBest = before.best === move.uci;
  const shareBefore = shareOf(before);
  const shareAfter = 1 - shareOf(after);
  const lost = playedBest ? 0 : Math.max(0, shareBefore - shareAfter);
  const onlyMove = new Chess(move.before).moves().length === 1;
  const close = shareBefore > 0.2 && shareBefore < 0.97;
  return {
    lost,
    shareBefore,
    shareAfter,
    secondShare:
      playedBest && close && !weighed.book && !onlyMove
        ? yield* secondShare(reader, weighed)
        : null,
    opponentErred: weighed.lastLost >= PUNISH_SHARE,
    onlyMove,
    book: weighed.book,
    playedBest,
    sacrifice: sacrificedPiece(move.before, move.uci) !== null,
    recapture:
      move.san.includes('x') && weighed.lastTo === move.uci.slice(2, 4),
  };
}

function judged(weighed: Weighed): JudgedMove {
  const { move, before, after } = weighed;
  return {
    before: move.before,
    after: move.after,
    uci: move.uci,
    best: before.best,
    reply: after.best,
    mateBefore: before.mate,
    mateAfter: after.mate === null ? null : -after.mate,
  };
}

function verdictOf(judgement: Judgement, weighed: Weighed): ChessVerdict {
  const { move, after } = weighed;
  const white = move.before.split(' ')[1] === 'w';
  const whiteShare = white ? judgement.shareAfter : 1 - judgement.shareAfter;
  const facts = judged(weighed);
  return {
    side: white ? 'white' : 'black',
    grade: gradeOf(judgement),
    whiteShare,
    shareBefore: judgement.shareBefore,
    shareAfter: judgement.shareAfter,
    retakes: judgement.recapture,
    opening: weighed.opening,
    score: writtenScore(whiteShare, after, !white),
    accuracy: moveAccuracy(judgement.lost),
    better: betterMove(
      move.before,
      weighed.before.best,
      judgement.playedBest || judgement.book
    ),
    faults: judgement.lost < 0.05 ? [] : faultsOf(facts),
    merits: meritsOf(facts),
  };
}

const EVEN: Reading = { score: 0, mate: null, best: '', raw: 0 };

export class ChessGameReviewer {
  readonly total: number;
  private readonly moves: readonly ChessReviewMove[];
  private readonly reader: ChessReader;
  private index = 0;
  private before: Reading | null = null;
  private lastLost = 0;
  private lastTo = '';
  private thought: Slices<ChessVerdict | null> | null = null;
  private ready: { readonly verdict: ChessVerdict | null } | null = null;
  private onBook = true;
  private readonly labels: string[] = [];

  constructor(
    moves: readonly ChessReviewMove[],
    options: { readonly nodes?: number; readonly from?: number } = {}
  ) {
    this.moves = moves;
    this.reader = new ChessReader(options.nodes);
    const from = Math.max(0, options.from ?? 0);
    this.total = Math.max(0, moves.length - from);
    for (const move of moves.slice(0, from)) this.note(move);
    this.index = from;
  }

  private note(move: ChessReviewMove): void {
    this.labels.push(move.san);
    this.onBook &&= inBook(this.labels);
  }

  think(): boolean {
    if (this.ready !== null) return true;
    this.thought ??= this.verdict();
    const step = this.thought.next();
    if (step.done !== true) return false;
    this.thought = null;
    this.ready = { verdict: step.value };
    return true;
  }

  next(): ChessVerdict | null {
    const verdict = this.ready?.verdict ?? this.rest();
    this.ready = null;
    return verdict;
  }

  private rest(): ChessVerdict | null {
    const thought = this.thought ?? this.verdict();
    this.thought = null;
    return finished(thought);
  }

  private *verdict(): Slices<ChessVerdict | null> {
    const move = this.moves[this.index];
    if (move === undefined) return null;
    const before =
      this.before ?? (yield* this.reader.reading(move.before)) ?? EVEN;
    const after = (yield* this.reader.reading(move.after)) ?? EVEN;
    this.note(move);
    const weighed: Weighed = {
      move,
      before,
      after,
      lastLost: this.lastLost,
      lastTo: this.lastTo,
      book: this.onBook,
      opening: this.onBook ? openingName(this.labels) : null,
    };
    const judgement = yield* weigh(this.reader, weighed);
    this.index += 1;
    this.before = after;
    this.lastLost = judgement.lost;
    this.lastTo = move.uci.slice(2, 4);
    return verdictOf(judgement, weighed);
  }
}
