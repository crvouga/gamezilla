import { present } from '@pkgs/assert-root-shared-ts/present';
import { encodeSokobanAction } from './sokoban-position';
import {
  isStandable,
  SOKOBAN_DIRECTIONS,
  type SokobanBoard,
  type SokobanDirection,
  squareAt,
} from './sokoban-types';

export type SokobanPushSolverOptions = {
  readonly maxExpansions: number;
};

export type SokobanPushSolution =
  | {
      readonly status: 'solved';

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

  readonly distance: readonly number[];
};

type Node = {
  readonly crates: readonly number[];
  readonly worker: number;
  readonly parent: Node | null;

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
  grid: Pick<Grid, 'width' | 'height' | 'walkable'>,
  goals: readonly number[]
): number[] {
  const distance = grid.walkable.map(() => Number.POSITIVE_INFINITY);
  const queue = [...goals];
  for (const goal of goals) distance[goal] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const at = present(queue[head], 'queue[head]');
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
      distance[before] = present(distance[at], 'distance[at]') + 1;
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
  const goals = goal.flatMap((isGoal, index) => (isGoal ? [index] : []));
  const base = { width: board.width, height: board.height, walkable, goal };
  return { ...base, distance: pushDistances(base, goals) };
}

function reachableGoalsOf(grid: Grid): readonly (readonly number[])[] {
  const reachable = grid.walkable.map((): number[] => []);
  grid.goal.forEach((isGoal, goal) => {
    if (!isGoal) return;
    const distances = pushDistances(grid, [goal]);
    reachable.forEach((goals, square) => {
      if (distances[square] !== Number.POSITIVE_INFINITY) goals.push(goal);
    });
  });
  return reachable;
}

type GoalFrame = {
  crate: number;
  index: number;
};

type GoalMatch = {
  readonly crateByGoal: Map<number, number>;
  readonly reachableGoals: readonly (readonly number[])[];
  readonly crateCount: number;
  readonly stepLimit: number;
};

function goalsOf(match: GoalMatch, crate: number): readonly number[] {
  return present(match.reachableGoals[crate], 'reachableGoals[crate]');
}

function claimGoal(
  match: GoalMatch,
  frames: readonly GoalFrame[],
  goal: number,
  crate: number
): void {
  match.crateByGoal.set(goal, crate);
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const frame = present(frames[index], 'frames[index]');
    const chosen = present(
      goalsOf(match, frame.crate)[frame.index - 1],
      'frames[index].goal'
    );
    match.crateByGoal.set(chosen, frame.crate);
  }
}

function placeCrate(match: GoalMatch, start: number): boolean {
  const tried = new Set<number>();
  const stack: GoalFrame[] = [{ crate: start, index: 0 }];
  for (let steps = 0; steps < match.stepLimit && stack.length > 0; steps += 1) {
    const frame = present(stack.at(-1), 'stack');
    const goals = goalsOf(match, frame.crate);
    if (frame.index >= goals.length) {
      stack.pop();
      continue;
    }
    const goal = present(goals[frame.index], 'reachableGoals goal');
    frame.index += 1;
    if (tried.has(goal)) continue;
    tried.add(goal);
    const assigned = match.crateByGoal.get(goal);
    if (assigned === undefined) {
      stack.pop();
      claimGoal(match, stack, goal, frame.crate);
      return true;
    }
    if (stack.length > match.crateCount) return false;
    stack.push({ crate: assigned, index: 0 });
  }
  return false;
}

function canMatchCratesToGoals(
  crates: readonly number[],
  reachableGoals: readonly (readonly number[])[]
): boolean {
  const match: GoalMatch = {
    crateByGoal: new Map(),
    reachableGoals,
    crateCount: crates.length,
    stepLimit:
      crates.reduce(
        (total, crate) =>
          total +
          present(reachableGoals[crate], 'reachableGoals[crate]').length,
        0
      ) + crates.length,
  };
  return crates.every((crate) => placeCrate(match, crate));
}

function reach(
  grid: Grid,
  crates: ReadonlySet<number>,
  worker: number
): number[] {
  const seen = new Set([worker]);
  const queue = [worker];
  for (let head = 0; head < queue.length; head += 1)
    for (const direction of SOKOBAN_DIRECTIONS) {
      const next = neighbour(
        grid,
        present(queue[head], 'queue[head]'),
        direction
      );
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
  return crates.reduce(
    (total, crate) =>
      total + present(grid.distance[crate], 'grid.distance[crate]'),
    0
  );
}

function keyOf(crates: readonly number[], region: readonly number[]): string {
  return `${[...crates].sort((a, b) => a - b).join(',')}|${Math.min(...region)}`;
}

type Frontier = {
  readonly node: Node;
  readonly cost: number;
  readonly order: number;
};

const HEAP_LEVELS = 32;

class MinHeap {
  readonly #items: Frontier[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(item: Frontier): void {
    const items = this.#items;
    items.push(item);
    let at = items.length - 1;
    for (let level = 0; level < HEAP_LEVELS && at > 0; level += 1) {
      const up = (at - 1) >> 1;
      if (
        !MinHeap.before(
          present(items[at], 'items[at]'),
          present(items[up], 'items[up]')
        )
      )
        break;
      [items[at], items[up]] = [
        present(items[up], 'items[up]'),
        present(items[at], 'items[at]'),
      ];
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
    for (let level = 0; level < HEAP_LEVELS; level += 1) {
      const left = at * 2 + 1;
      const right = left + 1;
      let best = at;
      if (
        left < items.length &&
        MinHeap.before(
          present(items[left], 'items[left]'),
          present(items[best], 'items[best]')
        )
      )
        best = left;
      if (
        right < items.length &&
        MinHeap.before(
          present(items[right], 'items[right]'),
          present(items[best], 'items[best]')
        )
      )
        best = right;
      if (best === at) return top;
      [items[at], items[best]] = [
        present(items[best], 'items[best]'),
        present(items[at], 'items[at]'),
      ];
      at = best;
    }
    return top;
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

function pathBack(
  before: ReadonlyMap<number, [number, SokobanDirection] | null>,
  to: number
): SokobanDirection[] {
  const path: SokobanDirection[] = [];
  let at = to;
  for (let link = 0; link < before.size; link += 1) {
    const step = before.get(at);
    if (step === null || step === undefined) break;
    const [previous, direction] = step;
    path.push(direction);
    at = previous;
  }
  return path.reverse();
}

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
      const next = neighbour(
        grid,
        present(queue[head], 'queue[head]'),
        direction
      );
      if (
        next >= 0 &&
        grid.walkable[next] &&
        !crates.has(next) &&
        !before.has(next)
      ) {
        before.set(next, [present(queue[head], 'queue[head]'), direction]);
        queue.push(next);
      }
    }
  return pathBack(before, to);
}

function pushChain(goal: Node): Node[] {
  const chain: Node[] = [];
  let at: Node = goal;
  for (let depth = goal.pushes; depth > 0; depth -= 1) {
    chain.push(at);
    at = present(at.parent, 'at.parent');
  }
  return chain.reverse();
}

function movesOf(grid: Grid, start: SokobanBoard, goal: Node): string {
  const chain = pushChain(goal);
  let worker =
    present(start.worker, 'start.worker').y * grid.width +
    present(start.worker, 'start.worker').x;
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
  return moves.map((direction) => encodeSokobanAction(direction)).join('');
}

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
  const reachableGoals = reachableGoalsOf(grid);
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
    const { node } = present(frontier.pop(), 'frontier.pop()');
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
      if (!canMatchCratesToGoals(child.crates, reachableGoals)) continue;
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
