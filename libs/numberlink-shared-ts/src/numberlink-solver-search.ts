import { present } from '@pkgs/assert-root-shared-ts/present';
import { endpointOwners } from './numberlink-path-validation';
import {
  allowsStep,
  forcedExit,
  hasCell,
  openEdge,
  portalExit,
  slots,
  track,
} from './numberlink-terrain';
import {
  type Cell,
  cellKey,
  type EndpointPair,
  type NumberlinkDefinition,
  type NumberlinkPath,
  type NumberlinkState,
  neighbors,
  sameCell,
} from './numberlink-types';

export type Search = {
  readonly definition: NumberlinkDefinition;
  readonly pairs: readonly EndpointPair[];
  readonly endpoints: ReadonlyMap<string, string>;
  readonly occupied: Set<string>;
  readonly pruneDeadEnds: boolean;
  readonly solutions: NumberlinkState[];
  readonly maxNodes: number;
  readonly maxSolutions: number;
  nodes: number;
  exhausted: boolean;
};

export function createSearch(
  definition: NumberlinkDefinition,
  maxNodes: number,
  maxSolutions: number
): Search {
  return {
    definition,
    maxNodes,
    maxSolutions,
    pairs: [...definition.pairs].sort((a, b) => distance(a) - distance(b)),
    endpoints: endpointOwners(definition),
    occupied: new Set(),
    pruneDeadEnds:
      definition.coverage === 'all' &&
      !definition.bridges?.length &&
      !definition.portals?.length,
    solutions: [],
    nodes: 0,
    exhausted: false,
  };
}

function distance(pair: EndpointPair): number {
  const [a, b] = pair.endpoints;
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

type SearchTask =
  | { readonly kind: 'pairs'; readonly paths: readonly NumberlinkPath[] }
  | {
      readonly kind: 'walk';
      readonly paths: readonly NumberlinkPath[];
      readonly pair: EndpointPair;
      readonly cells: readonly Cell[];
    }
  | {
      readonly kind: 'step';
      readonly paths: readonly NumberlinkPath[];
      readonly pair: EndpointPair;
      readonly cells: readonly Cell[];
      readonly next: Cell;
    }
  | { readonly kind: 'release'; readonly key: string };

const TASKS_PER_NODE = 16;

export function searchPairs(
  search: Search,
  paths: readonly NumberlinkPath[]
): void {
  const pending: SearchTask[] = [{ kind: 'pairs', paths }];
  const limit = TASKS_PER_NODE * (search.maxNodes + 1);
  for (let task = 0; task < limit && pending.length > 0; task++) {
    const current = pending.pop();
    if (current !== undefined)
      pending.push(...expandTask(search, current).reverse());
  }
  if (pending.length > 0)
    throw new Error('Numberlink search exceeded its task bound');
}

function expandTask(search: Search, task: SearchTask): SearchTask[] {
  switch (task.kind) {
    case 'pairs':
      return expandPairs(search, task.paths);
    case 'walk':
      return expandWalk(search, task);
    case 'step':
      return expandStep(search, task);
    case 'release':
      search.occupied.delete(task.key);
      return [];
  }
}

function recordSolution(
  search: Search,
  paths: readonly NumberlinkPath[]
): void {
  if (search.occupied.size === slots(search.definition))
    search.solutions.push({
      paths: paths.map((path) => ({ ...path, cells: [...path.cells] })),
    });
}

function expandPairs(
  search: Search,
  paths: readonly NumberlinkPath[]
): SearchTask[] {
  if (search.exhausted || search.solutions.length >= search.maxSolutions)
    return [];
  const pair = search.pairs[paths.length];
  if (pair === undefined) {
    recordSolution(search, paths);
    return [];
  }
  if (!remainingReachable(search, paths.length)) return [];
  const first = pair.endpoints[0];
  const key = cellKey(first);
  search.occupied.add(key);
  return [
    { kind: 'walk', paths, pair, cells: [first] },
    { kind: 'release', key },
  ];
}

function expandWalk(
  search: Search,
  task: Extract<SearchTask, { kind: 'walk' }>
): SearchTask[] {
  if (search.solutions.length >= search.maxSolutions || search.exhausted)
    return [];
  if (search.nodes >= search.maxNodes) {
    search.exhausted = true;
    return [];
  }
  search.nodes++;
  const current = present(
    task.cells[task.cells.length - 1],
    'cells[cells.length - 1]'
  );
  if (sameCell(current, task.pair.endpoints[1])) {
    const path = { pairId: task.pair.id, cells: task.cells };
    return [{ kind: 'pairs', paths: [...task.paths, path] }];
  }
  const prev = task.cells.at(-2);
  const exit = forcedExit(search.definition, prev, current);
  const candidates = exit ? [exit] : neighbors(search.definition, current);
  return candidates
    .filter((next) => allowsStep(search.definition, prev, current, next))
    .map(
      (next): SearchTask => ({
        kind: 'step',
        paths: task.paths,
        pair: task.pair,
        cells: task.cells,
        next,
      })
    );
}

function stepRevisitsBridge(
  search: Search,
  task: Extract<SearchTask, { kind: 'step' }>
): boolean {
  return (
    hasCell(search.definition.bridges, task.next) &&
    hasCell(task.cells, task.next)
  );
}

function stepIsClaimed(
  search: Search,
  task: Extract<SearchTask, { kind: 'step' }>,
  key: string
): boolean {
  const owner = search.endpoints.get(key);
  return (
    search.occupied.has(key) || (owner !== undefined && owner !== task.pair.id)
  );
}

function deadEndBlocksStep(
  search: Search,
  task: Extract<SearchTask, { kind: 'step' }>,
  current: Cell,
  key: string
): boolean {
  if (!search.pruneDeadEnds) return false;
  const finished = sameCell(task.next, task.pair.endpoints[1]);
  const tip = finished ? undefined : key;
  return (
    hasDeadEndNeighbor(search, current, tip) ||
    (finished && hasDeadEndNeighbor(search, task.next, tip))
  );
}

function expandStep(
  search: Search,
  task: Extract<SearchTask, { kind: 'step' }>
): SearchTask[] {
  const current = present(task.cells.at(-1), 'current cell');
  const key = track(search.definition, task.next, current);
  if (stepRevisitsBridge(search, task) || stepIsClaimed(search, task, key))
    return [];
  search.occupied.add(key);
  if (deadEndBlocksStep(search, task, current, key)) {
    search.occupied.delete(key);
    return [];
  }
  return [
    {
      kind: 'walk',
      paths: task.paths,
      pair: task.pair,
      cells: [...task.cells, task.next],
    },
    { kind: 'release', key },
  ];
}

function openNeighborCount(
  definition: NumberlinkDefinition,
  cell: Cell,
  occupied: ReadonlySet<string>,
  tip: string | undefined
): number {
  let available = 0;
  for (const next of neighbors(definition, cell)) {
    const nextKey = cellKey(next);
    if (
      (nextKey === tip || !occupied.has(nextKey)) &&
      openEdge(definition, cell, next)
    )
      available++;
    if (available === 2) return 2;
  }
  return available;
}

function hasDeadEndNeighbor(
  search: Search,
  closed: Cell,
  tip: string | undefined
): boolean {
  const { definition, endpoints, occupied } = search;
  for (const cell of neighbors(definition, closed)) {
    const key = cellKey(cell);
    if (
      occupied.has(key) ||
      endpoints.has(key) ||
      !openEdge(definition, closed, cell)
    )
      continue;
    if (openNeighborCount(definition, cell, occupied, tip) < 2) return true;
  }
  return false;
}

function remainingReachable(search: Search, start: number): boolean {
  return search.pairs.slice(start).every((pair) => {
    const pending = [pair.endpoints[0]];
    const seen = new Set<string>();
    for (let index = 0; index < pending.length; index++) {
      const cell = present(pending[index], 'pending[index]');
      if (sameCell(cell, pair.endpoints[1])) return true;
      const exit = portalExit(search.definition, cell);
      const adjacent = neighbors(search.definition, cell).filter((next) =>
        openEdge(search.definition, cell, next)
      );
      if (exit) adjacent.push(exit);
      for (const next of adjacent) {
        const key = cellKey(next);
        const endpoint = search.endpoints.get(key);
        if (
          seen.has(key) ||
          search.occupied.has(key) ||
          (endpoint !== undefined && endpoint !== pair.id)
        )
          continue;
        seen.add(key);
        pending.push(next);
      }
    }
    return false;
  });
}
