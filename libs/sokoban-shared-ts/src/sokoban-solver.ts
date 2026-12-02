import {
  applySokobanMove,
  initialSokobanPosition,
  SOKOBAN_ACTIONS,
  sokobanComplete,
} from './sokoban-position';
import {
  compareCells,
  SOKOBAN_DIRECTIONS,
  type SokobanBoard,
  type SokobanIssue,
  type SokobanPosition,
} from './sokoban-types';

export type SokobanSolution =
  | { readonly status: 'solved'; readonly actions: readonly string[] }
  | { readonly status: 'unsolvable' }
  | { readonly status: 'inconclusive' }
  | { readonly status: 'invalid'; readonly issues: readonly SokobanIssue[] };

export type SokobanSolverOptions = {
  readonly maxStates: number;
};

type Visit = { readonly parent: string | null; readonly action: string };

function positionKey(board: SokobanBoard, position: SokobanPosition): string {
  const crates = [...position.crates]
    .sort(compareCells)
    .map((crate) => crate.y * board.width + crate.x);
  return `${position.worker.y * board.width + position.worker.x}|${crates.join(',')}`;
}

function witness(visits: ReadonlyMap<string, Visit>, key: string): string[] {
  const actions: string[] = [];
  let at: string | null = key;
  // Each visit records an earlier parent, so the chain has at most visits.size links.
  for (let link = 0; at !== null && link < visits.size; link += 1) {
    const visit = visits.get(at);
    if (visit === undefined || visit.parent === null) break;
    actions.push(visit.action);
    at = visit.parent;
  }
  return actions.reverse();
}

type Entry = { readonly key: string; readonly position: SokobanPosition };

type Search = {
  readonly board: SokobanBoard;
  readonly visits: Map<string, Visit>;
  readonly queue: Entry[];
  readonly maxStates: number;
};

function expandEntry(
  search: Search,
  current: Entry
): SokobanSolution | undefined {
  const { board, visits, queue, maxStates } = search;
  for (const direction of SOKOBAN_DIRECTIONS) {
    const next = applySokobanMove(board, current.position, direction);
    if (!next.valid) continue;
    const key = positionKey(board, next.value);
    if (visits.has(key)) continue;
    visits.set(key, {
      parent: current.key,
      action: SOKOBAN_ACTIONS[direction],
    });
    if (sokobanComplete(board, next.value))
      return { status: 'solved', actions: witness(visits, key) };
    if (visits.size > maxStates) return { status: 'inconclusive' };
    queue.push({ key, position: next.value });
  }
  return undefined;
}

export function solveSokoban(
  board: SokobanBoard,
  options: SokobanSolverOptions
): SokobanSolution {
  const start = initialSokobanPosition(board);
  if (!start.valid) return { status: 'invalid', issues: start.issues };
  if (sokobanComplete(board, start.value))
    return { status: 'solved', actions: [] };
  if (!(options.maxStates >= 1)) return { status: 'inconclusive' };
  const startKey = positionKey(board, start.value);
  const visits = new Map<string, Visit>([
    [startKey, { parent: null, action: '' }],
  ]);
  const queue: Entry[] = [{ key: startKey, position: start.value }];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (current === undefined) break;
    const outcome = expandEntry(
      { board, visits, queue, maxStates: options.maxStates },
      current
    );
    if (outcome !== undefined) return outcome;
  }
  return { status: 'unsolvable' };
}
