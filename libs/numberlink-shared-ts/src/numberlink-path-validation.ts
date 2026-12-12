import { present } from '@pkgs/assert-root-shared-ts/present';
import { allowsStep, forcedExit, hasCell, track } from './numberlink-terrain';
import {
  cellKey,
  type EndpointPair,
  inBounds,
  type NumberlinkDefinition,
  type NumberlinkIssue,
  type NumberlinkPath,
  sameCell,
} from './numberlink-types';

type PathContext = {
  readonly definition: NumberlinkDefinition;
  readonly pair: EndpointPair;
  readonly endpoints: ReadonlyMap<string, string>;
  readonly occupied: Set<string>;
};

export function pathIssues(
  path: NumberlinkPath,
  ctx: PathContext
): NumberlinkIssue[] {
  const first = path.cells[0];
  const issues: NumberlinkIssue[] = [];
  if (
    first === undefined ||
    !ctx.pair.endpoints.some((cell) => sameCell(cell, first))
  )
    issues.push({
      code: 'start_at_endpoint',
      message: 'Start a path at one of its matching endpoints.',
      pairId: path.pairId,
    });
  const visited = new Set<string>();
  for (const [index, cell] of path.cells.entries()) {
    const code = invalidCell(path, index, ctx);
    if (code !== null) issues.push({ ...code, cell, pairId: path.pairId });
    if (hasCell(ctx.definition.bridges, cell) && visited.has(cellKey(cell)))
      issues.push({
        code: 'path_collision',
        message: 'Use each bridge once per pair.',
        cell,
      });
    visited.add(cellKey(cell));
    ctx.occupied.add(track(ctx.definition, cell, path.cells[index - 1]));
    if (
      index === path.cells.length - 1 &&
      forcedExit(ctx.definition, path.cells[index - 1], cell)
    )
      issues.push({
        code: 'missing_exit',
        message: 'Continue at the paired portal.',
        cell,
      });
  }
  return issues;
}

function invalidCell(
  path: NumberlinkPath,
  index: number,
  ctx: PathContext
): NumberlinkIssue | null {
  const cell = present(path.cells[index], 'path.cells[index]');
  if (!inBounds(ctx.definition, cell) || hasCell(ctx.definition.holes, cell))
    return { code: 'path_outside', message: 'Keep the path inside the board.' };
  if (ctx.occupied.has(track(ctx.definition, cell, path.cells[index - 1])))
    return {
      code: 'path_collision',
      message: 'A path cannot revisit a cell or share one with another path.',
    };
  const previous = path.cells[index - 1];
  if (
    previous !== undefined &&
    !allowsStep(ctx.definition, path.cells[index - 2], previous, cell)
  )
    return {
      code: 'path_gap',
      message:
        'Follow open edges, cross bridges straight and use paired portals.',
    };
  return endpointIssue(ctx.endpoints.get(cellKey(cell)), path, index);
}
function endpointIssue(
  endpoint: string | undefined,
  path: NumberlinkPath,
  index: number
): NumberlinkIssue | null {
  if (endpoint !== undefined && endpoint !== path.pairId)
    return {
      code: 'other_endpoint',
      message: 'This endpoint belongs to another pair.',
    };
  if (endpoint !== undefined && index > 0 && index !== path.cells.length - 1)
    return {
      code: 'past_endpoint',
      message: 'A path stops when it reaches its matching endpoint.',
    };
  return null;
}

export function endpointOwners(
  definition: NumberlinkDefinition
): Map<string, string> {
  return new Map(
    definition.pairs.flatMap((pair) =>
      pair.endpoints.map((cell) => [cellKey(cell), pair.id] as const)
    )
  );
}
