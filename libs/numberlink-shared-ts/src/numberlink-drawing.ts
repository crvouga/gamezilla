import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  allowsStep,
  forcedExit,
  hasCell,
  portalExit,
  touching,
} from './numberlink-terrain';
import {
  type Cell,
  inBounds,
  type NumberlinkAction,
  type NumberlinkDefinition,
  type NumberlinkPath,
  type NumberlinkState,
  sameCell,
} from './numberlink-types';

export type DrawingOutcome =
  | 'unchanged'
  | 'extended'
  | 'backtracked'
  | 'blocked';

export type DrawingMove = {
  readonly drawing: NumberlinkAction;
  readonly outcome: DrawingOutcome;
};

function prefix(
  board: NumberlinkDefinition,
  cells: readonly Cell[],
  index: number
): readonly Cell[] {
  const cell = cells[index];
  const exit = cell && forcedExit(board, cells[index - 1], cell);
  return cells.slice(0, index + (exit ? 2 : 1));
}

export function pathAt(
  definition: NumberlinkDefinition,
  state: NumberlinkState,
  at: Cell
) {
  if (!hasCell(definition.bridges, at))
    return state.paths.find((path) => hasCell(path.cells, at));
  const paths = state.paths.filter((path) => hasCell(path.cells, at));
  if (paths.length < 2) return paths[0];
  const heads = paths.filter((path) => {
    const last = path.cells.at(-1);
    return last && sameCell(last, at);
  });
  return heads.length === 1 ? heads[0] : undefined;
}

export function startNumberlinkDrawing(
  definition: NumberlinkDefinition,
  state: NumberlinkState,
  at: Cell
): NumberlinkAction | null {
  const endpointPair = definition.pairs.find((pair) =>
    pair.endpoints.some((endpoint) => sameCell(endpoint, at))
  );
  if (endpointPair !== undefined)
    return { pairId: endpointPair.id, cells: [at] };
  const owner = pathAt(definition, state, at);
  if (owner === undefined) return null;
  const index = owner.cells.findIndex((cell) => sameCell(cell, at));
  return {
    pairId: owner.pairId,
    cells: prefix(definition, owner.cells, index),
  };
}

export function drawingReachedMatch(
  definition: NumberlinkDefinition,
  drawing: NumberlinkAction
): boolean {
  const last = drawing.cells.at(-1);
  const pair = definition.pairs.find((entry) => entry.id === drawing.pairId);
  return (
    last !== undefined &&
    drawing.cells.length > 1 &&
    pair?.endpoints.some((endpoint) => sameCell(endpoint, last)) === true
  );
}

export type ReachedEndPlace = 'open' | 'end' | 'stroke' | 'beyond';

export function reachedEndPlace(
  definition: NumberlinkDefinition,
  drawing: NumberlinkAction,
  at: Cell
): ReachedEndPlace {
  if (!drawingReachedMatch(definition, drawing)) return 'open';
  const end = drawing.cells.at(-1);
  if (end !== undefined && sameCell(end, at)) return 'end';
  return drawing.cells.some((cell) => sameCell(cell, at)) ? 'stroke' : 'beyond';
}

function extendOneCell(
  definition: NumberlinkDefinition,
  drawing: NumberlinkAction,
  to: Cell
): DrawingMove {
  const unchanged: DrawingMove = { drawing, outcome: 'unchanged' };
  const last = drawing.cells.at(-1);
  if (last === undefined || !inBounds(definition, to) || sameCell(last, to))
    return unchanged;
  const visited = drawing.cells.findIndex((cell) => sameCell(cell, to));
  if (visited >= 0)
    return {
      drawing: {
        ...drawing,
        cells: prefix(definition, drawing.cells, visited),
      },
      outcome: 'backtracked',
    };
  if (!touching(definition, last, to)) return unchanged;
  if (!allowsStep(definition, drawing.cells.at(-2), last, to))
    return { drawing, outcome: 'blocked' };
  if (
    definition.pairs.some(
      (pair) =>
        pair.id !== drawing.pairId &&
        (sameCell(pair.endpoints[0], to) || sameCell(pair.endpoints[1], to))
    )
  )
    return { drawing, outcome: 'blocked' };
  if (drawingReachedMatch(definition, drawing)) return unchanged;
  const exit = portalExit(definition, to);
  return {
    drawing: {
      ...drawing,
      cells: exit ? [...drawing.cells, to, exit] : [...drawing.cells, to],
    },
    outcome: 'extended',
  };
}

export function extendNumberlinkDrawing(
  definition: NumberlinkDefinition,
  drawing: NumberlinkAction,
  to: Cell
): DrawingMove {
  const last = drawing.cells.at(-1);
  if (
    !last ||
    definition.hex ||
    definition.portals?.length ||
    !inBounds(definition, to) ||
    (last.x !== to.x && last.y !== to.y)
  )
    return extendOneCell(definition, drawing, to);
  const dx = to.x - last.x;
  const dy = to.y - last.y;
  let move: DrawingMove = { drawing, outcome: 'unchanged' };
  for (let step = 1; step <= Math.abs(dx) + Math.abs(dy); step++) {
    const next = extendOneCell(definition, move.drawing, {
      x: last.x + step * Math.sign(dx),
      y: last.y + step * Math.sign(dy),
    });
    if (next.outcome === 'blocked') return next;
    if (next.outcome === 'unchanged') break;
    move = next;
  }
  return move;
}

function sharedPrefix(a: readonly Cell[], b: readonly Cell[]): number {
  const limit = Math.min(a.length, b.length);
  for (let length = 0; length < limit; length++)
    if (
      !sameCell(
        present(a[length], 'a[length]'),
        present(b[length], 'b[length]')
      )
    )
      return length;
  return limit;
}

export function severedTails(
  before: NumberlinkState,
  after: NumberlinkState
): readonly NumberlinkPath[] {
  return before.paths.flatMap((path): readonly NumberlinkPath[] => {
    const next = after.paths.find((entry) => entry.pairId === path.pairId);
    const kept = sharedPrefix(path.cells, next?.cells ?? []);
    if (kept >= path.cells.length) return [];
    return [
      { pairId: path.pairId, cells: path.cells.slice(Math.max(kept - 1, 0)) },
    ];
  });
}
