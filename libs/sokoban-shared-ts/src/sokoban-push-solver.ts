import { SOKOBAN_ACTIONS } from './sokoban-position';
import {
  isStandable,
  SOKOBAN_DIRECTIONS,
  type SokobanBoard,
  type SokobanDirection,
  squareAt,
} from './sokoban-types';

/**
 * Proof tooling for imported catalogs, never run during play. It searches over
 * pushes (not steps), so it reaches the deeper puzzles a move-by-move search
 * cannot, and it returns the same lowercase move string a catalog entry ships.
 */
export type SokobanPushSolverOptions = {
  /** The most search nodes expanded before the search gives up. */
  readonly maxExpansions: number;
};

export type SokobanPushSolution =
  | {
      readonly status: 'solved';
      /** One lowercase `l`, `r`, `u` or `d` per step, pushes included. */
      readonly moves: string;
      readonly pushes: number;
    }
  | { readonly status: 'unsolved' };

const DELTAS: Readonly<Record<SokobanDirection, readonly [number, number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

type Grid = {
  readonly width: number;
  readonly height: number;
  readonly walkable: readonly boolean[];
  readonly goal: readonly boolean[];
  /** Fewest pushes from each square to some goal; `Infinity` for dead squares. */
  readonly distance: readonly number[];
};

type Node = {
  readonly crates: readonly number[];
  readonly worker: number;
  readonly parent: Node | null;
  /** The push that made this node: the crate square before it and the direction. */
  readonly from: number;
  readonly direction: SokobanDirection;
  readonly pushes: number;
};

function neighbour(
  grid: Pick<Grid, 'width' | 'height'>,
  index: number,
  direction: SokobanDirection
): number {
  const [dx, dy] = DELTAS[direction];
  const x = (index % grid.width) + dx;
  const y = Math.floor(index / grid.width) + dy;
  return x < 0 || y < 0 || x >= grid.width || y >= grid.height
    ? -1
    : y * grid.width + x;
}

function pushDistances(
  grid: Pick<Grid, 'width' | 'height' | 'walkable' | 'goal'>
): number[] {
  const distance = grid.walkable.map(() => Number.POSITIVE_INFINITY);
  const queue: number[] = [];
  grid.goal.forEach((isGoal, index) => {
    if (isGoal) {
      distance[index] = 0;
      queue.push(index);
    }
  });
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head]!;
    for (const direction of SOKOBAN_DIRECTIONS) {
      const opposite = OPPOSITE[direction];
      const before = neighbour(grid, at, opposite);
      const standing = before < 0 ? -1 : neighbour(grid, before, opposite);
      if (
        before < 0 ||
        standing < 0 ||
        !grid.walkable[before] ||
        !grid.walkable[standing] ||
        distance[before] !== Number.POSITIVE_INFINITY
      )
        continue;
      distance[before] = distance[at]! + 1;
      queue.push(before);
    }
  }
  return distance;
}

const OPPOSITE: Readonly<Record<SokobanDirection, SokobanDirection>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

function gridOf(board: SokobanBoard): Grid {
  const walkable = board.squares.map((_, index) =>
    isStandable(
      squareAt(board, {
        x: index % board.width,
        y: Math.floor(index / board.width),
      })
    )
  );
  const goal = board.squares.map((square) => square === 'goal');
  const base = { width: board.width, height: board.height, walkable, goal };
  return { ...base, distance: pushDistances(base) };
}

/** Squares the worker can reach without pushing; also names the region. */
function reach(
  grid: Grid,
  crates: ReadonlySet<number>,
  worker: number
): number[] {
  const seen = new Set([worker]);
  const queue = [worker];
  for (let head = 0; head < queue.length; head += 1)
    for (const direction of SOKOBAN_DIRECTIONS) {
      const next = neighbour(grid, queue[head]!, direction);
      if (
        next >= 0 &&
        grid.walkable[next] &&
        !crates.has(next) &&
        !seen.has(next)
      ) {
        seen.add(next);
        queue.push(next);
      }
    }
  return queue;
}

/** A 2x2 block of walls and crates that holds a crate off its goal can never move. */
function frozenSquare(
  grid: Grid,
  crates: ReadonlySet<number>,
  at: number
): boolean {
  const solid = (index: number): boolean =>
    index < 0 || !grid.walkable[index] || crates.has(index);
  for (const vertical of ['up', 'down'] as const)
    for (const horizontal of ['left', 'right'] as const) {
      const side = neighbour(grid, at, horizontal);
      const above = neighbour(grid, at, vertical);
      const corner =
        side < 0 || above < 0 ? -1 : neighbour(grid, side, vertical);
      if (!solid(side) || !solid(above) || !solid(corner)) continue;
      const block = [at, side, above, corner].filter((index) => index >= 0);
      if (block.some((index) => crates.has(index) && !grid.goal[index]))
        return true;
    }
  return false;
}

function heuristic(grid: Grid, crates: readonly number[]): number {
  return crates.reduce((total, crate) => total + grid.distance[crate]!, 0);
}

function keyOf(crates: readonly number[], region: readonly number[]): string {
  return `${[...crates].sort((a, b) => a - b).join(',')}|${Math.min(...region)}`;
}

type Frontier = {
  readonly node: Node;
  readonly cost: number;
  readonly order: number;
};

class MinHeap {
  readonly #items: Frontier[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(item: Frontier): void {
    const items = this.#items;
    items.push(item);
    let at = items.length - 1;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (!MinHeap.before(items[at]!, items[up]!)) break;
      [items[at], items[up]] = [items[up]!, items[at]!];
      at = up;
    }
  }

  pop(): Frontier | undefined {
    const items = this.#items;
    const top = items[0];
    const last = items.pop();
    if (last === undefined || top === undefined) return top;
    if (items.length === 0) return top;
    items[0] = last;
    let at = 0;
    for (;;) {
      const left = at * 2 + 1;
      const right = left + 1;
      let best = at;
      if (left < items.length && MinHeap.before(items[left]!, items[best]!))
        best = left;
      if (right < items.length && MinHeap.before(items[right]!, items[best]!))
        best = right;
      if (best === at) return top;
      [items[at], items[best]] = [items[best]!, items[at]!];
      at = best;
    }
  }

  static before(a: Frontier, b: Frontier): boolean {
    return a.cost !== b.cost ? a.cost < b.cost : a.order < b.order;
  }
}

function successors(grid: Grid, node: Node): Node[] {
  const crates = new Set(node.crates);
  const region = new Set(reach(grid, crates, node.worker));
  const next: Node[] = [];
  for (const crate of node.crates)
    for (const direction of SOKOBAN_DIRECTIONS) {
      const standing = neighbour(grid, crate, OPPOSITE[direction]);
      const target = neighbour(grid, crate, direction);
      if (
        standing < 0 ||
        target < 0 ||
        !region.has(standing) ||
        !grid.walkable[target] ||
        crates.has(target) ||
        grid.distance[target] === Number.POSITIVE_INFINITY
      )
        continue;
      const moved = node.crates.map((at) => (at === crate ? target : at));
      if (frozenSquare(grid, new Set(moved), target)) continue;
      next.push({
        crates: moved,
        worker: crate,
        parent: node,
        from: crate,
        direction,
        pushes: node.pushes + 1,
      });
    }
  return next;
}

/** Shortest walk between squares with the crates where they stand. */
function walk(
  grid: Grid,
  crates: ReadonlySet<number>,
  from: number,
  to: number
): SokobanDirection[] {
  const before = new Map<number, [number, SokobanDirection] | null>([
    [from, null],
  ]);
  const queue = [from];
  for (let head = 0; head < queue.length && !before.has(to); head += 1)
    for (const direction of SOKOBAN_DIRECTIONS) {
      const next = neighbour(grid, queue[head]!, direction);
      if (
        next >= 0 &&
        grid.walkable[next] &&
        !crates.has(next) &&
        !before.has(next)
      ) {
        before.set(next, [queue[head]!, direction]);
        queue.push(next);
      }
    }
  const path: SokobanDirection[] = [];
  for (let at = to; before.get(at) !== null && before.get(at) !== undefined; ) {
    const [previous, direction] = before.get(at)!;
    path.push(direction);
    at = previous;
  }
  return path.reverse();
}

function movesOf(grid: Grid, start: SokobanBoard, goal: Node): string {
  const chain: Node[] = [];
  for (let at: Node | null = goal; at?.parent; at = at.parent) chain.push(at);
  chain.reverse();
  let worker = start.worker!.y * grid.width + start.worker!.x;
  let crates = start.crates.map((crate) => crate.y * grid.width + crate.x);
  const moves: SokobanDirection[] = [];
  for (const push of chain) {
    const standing = neighbour(grid, push.from, OPPOSITE[push.direction]);
    moves.push(
      ...walk(grid, new Set(crates), worker, standing),
      push.direction
    );
    crates = crates.map((at) =>
      at === push.from ? neighbour(grid, at, push.direction) : at
    );
    worker = push.from;
  }
  return moves.map((direction) => SOKOBAN_ACTIONS[direction]).join('');
}

/**
 * A* over pushes, guided by the sum of each crate's fewest pushes to a goal.
 * The search is deterministic and bounded by expansions, never by time, so a
 * host cannot change the answer. It claims a solution, never a shortest one.
 */
export function solveSokobanByPushes(
  board: SokobanBoard,
  options: SokobanPushSolverOptions
): SokobanPushSolution {
  if (board.worker === null) return { status: 'unsolved' };
  const grid = gridOf(board);
  const crates = board.crates.map((crate) => crate.y * grid.width + crate.x);
  const root: Node = {
    crates,
    worker: board.worker.y * grid.width + board.worker.x,
    parent: null,
    from: -1,
    direction: 'up',
    pushes: 0,
  };
  const done = (node: Node): boolean =>
    node.crates.every((at) => grid.goal[at]);
  if (crates.some((at) => grid.distance[at] === Number.POSITIVE_INFINITY))
    return { status: 'unsolved' };
  const seen = new Set([
    keyOf(root.crates, reach(grid, new Set(root.crates), root.worker)),
  ]);
  const frontier = new MinHeap();
  let order = 0;
  frontier.push({ node: root, cost: heuristic(grid, crates), order });
  for (
    let expanded = 0;
    frontier.size > 0 && expanded < options.maxExpansions;
    expanded += 1
  ) {
    const { node } = frontier.pop()!;
    if (done(node))
      return {
        status: 'solved',
        moves: movesOf(grid, board, node),
        pushes: node.pushes,
      };
    for (const child of successors(grid, node)) {
      const key = keyOf(
        child.crates,
        reach(grid, new Set(child.crates), child.worker)
      );
      if (seen.has(key)) continue;
      seen.add(key);
      order += 1;
      frontier.push({
        node: child,
        cost: child.pushes + heuristic(grid, child.crates),
        order,
      });
    }
  }
  return { status: 'unsolved' };
}
