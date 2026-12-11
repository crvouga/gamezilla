import { evaluatePosition, PIECE_WORTH } from './engine-evaluate';
import {
  BOUND,
  EngineMemory,
  MATE,
  MATE_BOUND,
  toTable,
  type Window,
} from './engine-memory';
import {
  MOVE_FLAG,
  moveFlag,
  moveFrom,
  movePromotion,
  moveTo,
  moveUci,
} from './engine-move-code';
import { engineLegalMoves, pseudoMoves } from './engine-moves';
import { at, KING } from './engine-piece';
import { EnginePosition, MAX_LINE } from './engine-position';
import { finished, type Slices } from './slices';

const INFINITE = 31_000;
const DEEPEST = MAX_LINE - 2;
const CHECK_EXTENSION_LIMIT = 6;
const DELTA_MARGIN = 180;

type Frame = {
  alpha: number;
  beta: number;
  floor: number;
  best: number;
  bestMove: number;
  depth: number;
  quiet: boolean;
  checked: boolean;
  legal: number;
  next: number;
  current: number;
  moves: number[];
  worth: number[];
};

function blankFrame(): Frame {
  return {
    alpha: 0,
    beta: 0,
    floor: 0,
    best: 0,
    bestMove: 0,
    depth: 0,
    quiet: false,
    checked: false,
    legal: 0,
    next: 0,
    current: 0,
    moves: [],
    worth: [],
  };
}

function boundOf(frame: Frame, cut: boolean): number {
  if (cut) return BOUND.atLeast;
  return frame.best > frame.floor ? BOUND.exact : BOUND.atMost;
}

const SLICE_STEPS = 4000;

export type EngineRun = { readonly score: number; readonly move: number };

type SearchLimits = {
  readonly depth: number;
  readonly nodes: number;
  readonly without: number;
};

export class EngineSearch {
  readonly position: EnginePosition;
  private readonly table: EngineMemory;
  private readonly frames: readonly Frame[] = Array.from(
    { length: MAX_LINE },
    blankFrame
  );
  private readonly killers = new Int32Array(MAX_LINE);
  private readonly history = new Int32Array(128 * 128);
  private ply = 0;
  private nodes = 0;
  private rootDepth = 0;

  constructor(fen: string, table = new EngineMemory()) {
    this.position = new EnginePosition(fen);
    this.table = table;
  }

  turnTo(fen: string): EngineSearch {
    return new EngineSearch(fen, this.table);
  }

  best(limits: SearchLimits): EngineRun | null {
    return finished(this.search(limits));
  }

  *search(limits: SearchLimits): Slices<EngineRun | null> {
    this.nodes = 0;
    let found: EngineRun | null = null;
    let hint = 0;
    for (let depth = 1; depth <= limits.depth; depth++) {
      const run = yield* this.run({ ...limits, depth }, hint);
      if (run === null) break;
      found = run;
      hint = run.move;
      if (Math.abs(run.score) > MATE_BOUND) break;
    }
    return found;
  }

  line(first: number, length: number): string[] {
    const uci: string[] = [];
    let move = first;
    for (let step = 0; step < length && move !== 0; step++) {
      if (!engineLegalMoves(this.position).includes(move)) break;
      this.position.make(move);
      uci.push(moveUci(move));
      move = this.table.move(this.table.slot(this.position));
    }
    for (let step = 0; step < uci.length; step++) this.position.unmake();
    return uci;
  }

  private *run(limits: SearchLimits, hint: number): Slices<EngineRun | null> {
    this.ply = 0;
    this.rootDepth = limits.depth;
    this.expand(limits.depth, { alpha: -INFINITE, beta: INFINITE }, hint);
    const root = this.frame(0);
    if (limits.without !== 0)
      root.moves = root.moves.filter((move) => move !== limits.without);
    root.worth = this.order(root.moves, hint);
    for (let step = 0; step < limits.nodes * 64; step++) {
      if (this.nodes > limits.nodes) return this.abandon();
      if (this.advance()) return { score: root.best, move: root.bestMove };
      if (step % SLICE_STEPS === SLICE_STEPS - 1) yield;
    }
    return this.abandon();
  }

  private abandon(): null {
    for (let left = this.ply; left > 0; left--) this.position.unmake();
    this.ply = 0;
    return null;
  }

  private frame(ply: number): Frame {
    return this.frames[ply] ?? blankFrame();
  }

  private advance(): boolean {
    const frame = this.frame(this.ply);
    const move = this.take(frame);
    if (move === 0) {
      frame.best = this.settle(frame);
      if (this.ply === 0) return true;
      this.retreat(-frame.best);
      return false;
    }
    if (!this.position.make(move)) return false;
    frame.legal += 1;
    frame.current = move;
    this.ply += 1;
    const known = this.enter(frame.depth - 1, {
      alpha: -frame.beta,
      beta: -frame.alpha,
    });
    if (known !== null) this.retreat(-known);
    return false;
  }

  private retreat(score: number): void {
    this.ply -= 1;
    this.position.unmake();
    const frame = this.frame(this.ply);
    if (score <= frame.best) return;
    frame.best = score;
    frame.bestMove = frame.current;
    if (score <= frame.alpha) return;
    frame.alpha = score;
    if (score >= frame.beta) this.reward(frame);
  }

  private reward(frame: Frame): void {
    const move = frame.current;
    if (at(this.position.squares, moveTo(move)) !== 0) return;
    this.killers[this.ply] = move;
    const slot = moveFrom(move) * 128 + moveTo(move);
    this.history[slot] = at(this.history, slot) + frame.depth * frame.depth;
  }

  private take(frame: Frame): number {
    if (frame.alpha >= frame.beta) return 0;
    let chosen = frame.next;
    for (let index = frame.next + 1; index < frame.moves.length; index++)
      if ((frame.worth[index] ?? 0) > (frame.worth[chosen] ?? 0))
        chosen = index;
    const move = frame.moves[chosen] ?? 0;
    frame.moves[chosen] = frame.moves[frame.next] ?? 0;
    frame.worth[chosen] = frame.worth[frame.next] ?? 0;
    frame.next += 1;
    return frame.next > frame.moves.length ? 0 : move;
  }

  private settle(frame: Frame): number {
    if (frame.quiet) return frame.best;
    const cut = frame.alpha >= frame.beta;
    if (frame.legal === 0 && !cut) return frame.checked ? this.ply - MATE : 0;
    const bound = boundOf(frame, cut);
    this.table.keep(this.position, {
      score: toTable(frame.best, this.ply),
      move: frame.bestMove,
      depth: frame.depth,
      bound,
    });
    return frame.best;
  }

  private enter(depth: number, window: Window): number | null {
    this.nodes += 1;
    if (this.position.repeats()) return 0;
    if (this.ply >= DEEPEST) return evaluatePosition(this.position);
    const slot = this.table.slot(this.position);
    if (depth > 0) {
      const known = this.table.cut(slot, depth, window, this.ply);
      if (known !== null) return known;
    }
    return this.expand(depth, window, this.table.move(slot));
  }

  private expand(depth: number, window: Window, hint: number): number | null {
    const checked = this.position.inCheck();
    const extended =
      checked && this.ply < this.rootDepth + CHECK_EXTENSION_LIMIT;
    const reach = extended ? Math.max(depth + 1, 1) : depth;
    const quiet = reach <= 0;
    const standing = quiet ? evaluatePosition(this.position) : -INFINITE;
    if (standing >= window.beta) return standing;
    const frame = this.frame(this.ply);
    frame.alpha = Math.max(window.alpha, standing);
    frame.beta = window.beta;
    frame.floor = window.alpha;
    frame.best = standing;
    frame.bestMove = 0;
    frame.depth = reach;
    frame.quiet = quiet;
    frame.checked = checked;
    frame.legal = 0;
    frame.next = 0;
    frame.current = 0;
    const moves = pseudoMoves(this.position, quiet);
    frame.moves = quiet ? this.worthwhile(moves, standing, frame.alpha) : moves;
    frame.worth = this.order(frame.moves, hint);
    return null;
  }

  private worthwhile(
    moves: number[],
    standing: number,
    alpha: number
  ): number[] {
    return moves.filter(
      (move) =>
        movePromotion(move) !== 0 ||
        standing + this.victim(move) + DELTA_MARGIN > alpha
    );
  }

  private victim(move: number): number {
    if (moveFlag(move) === MOVE_FLAG.enPassant) return at(PIECE_WORTH, 1);
    return at(PIECE_WORTH, Math.abs(at(this.position.squares, moveTo(move))));
  }

  private order(moves: readonly number[], hint: number): number[] {
    const killer = at(this.killers, this.ply);
    return moves.map((move) => {
      if (move === hint) return 1_000_000;
      const victim = this.victim(move);
      const promotion = at(PIECE_WORTH, movePromotion(move));
      if (victim + promotion > 0) {
        const attacker = Math.abs(at(this.position.squares, moveFrom(move)));
        return 100_000 + (victim + promotion) * 10 - Math.min(attacker, KING);
      }
      if (move === killer) return 90_000;
      return Math.min(
        at(this.history, moveFrom(move) * 128 + moveTo(move)),
        80_000
      );
    });
  }
}

export function isMateScore(score: number): boolean {
  return Math.abs(score) > MATE_BOUND;
}

export function mateDistance(score: number): number | null {
  if (!isMateScore(score)) return null;
  const moves = Math.ceil((MATE - Math.abs(score)) / 2);
  return score > 0 ? moves : -moves;
}
