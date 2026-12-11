import { at } from './engine-piece';
import { type EnginePosition, MAX_LINE } from './engine-position';

export const MATE = 30_000;
export const MATE_BOUND = MATE - MAX_LINE * 2;
const TABLE_SIZE = 1 << 16;

export const BOUND = { exact: 1, atLeast: 2, atMost: 3 } as const;

export class EngineMemory {
  private readonly high = new Int32Array(TABLE_SIZE);
  private readonly low = new Int32Array(TABLE_SIZE);
  private readonly scores = new Int32Array(TABLE_SIZE);
  private readonly moves = new Int32Array(TABLE_SIZE);
  private readonly depths = new Int8Array(TABLE_SIZE);
  private readonly bounds = new Int8Array(TABLE_SIZE);

  slot(position: EnginePosition): number {
    const index = position.low & (TABLE_SIZE - 1);
    return at(this.high, index) === position.high &&
      at(this.low, index) === position.low &&
      at(this.bounds, index) !== 0
      ? index
      : -1;
  }

  move(slot: number): number {
    return slot < 0 ? 0 : at(this.moves, slot);
  }

  cut(slot: number, depth: number, window: Window, ply: number): number | null {
    if (slot < 0 || at(this.depths, slot) < depth) return null;
    const score = fromTable(at(this.scores, slot), ply);
    const bound = at(this.bounds, slot);
    if (bound === BOUND.exact) return score;
    if (bound === BOUND.atLeast && score >= window.beta) return score;
    return bound === BOUND.atMost && score <= window.alpha ? score : null;
  }

  keep(position: EnginePosition, entry: TableEntry): void {
    const index = position.low & (TABLE_SIZE - 1);
    this.high[index] = position.high;
    this.low[index] = position.low;
    this.scores[index] = entry.score;
    this.moves[index] = entry.move;
    this.depths[index] = entry.depth;
    this.bounds[index] = entry.bound;
  }
}

export type Window = { readonly alpha: number; readonly beta: number };

type TableEntry = {
  readonly score: number;
  readonly move: number;
  readonly depth: number;
  readonly bound: number;
};

function fromTable(score: number, ply: number): number {
  if (score > MATE_BOUND) return score - ply;
  return score < -MATE_BOUND ? score + ply : score;
}

export function toTable(score: number, ply: number): number {
  if (score > MATE_BOUND) return score + ply;
  return score < -MATE_BOUND ? score - ply : score;
}
