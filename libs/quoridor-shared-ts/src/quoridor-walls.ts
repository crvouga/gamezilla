import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type Quoridor,
  type QuoridorWall,
  quoridorDistance,
  quoridorWall,
} from './quoridor-geometry';

export type QuoridorWallRefusal =
  | 'finished'
  | 'outside'
  | 'no-walls'
  | 'overlap'
  | 'crossing'
  | 'blocks-path';

function sameLineOverlap(wall: QuoridorWall, other: QuoridorWall): boolean {
  if (wall.direction === 'h')
    return wall.y === other.y && Math.abs(wall.x - other.x) < 2;
  return wall.x === other.x && Math.abs(wall.y - other.y) < 2;
}

function conflictWith(
  wall: QuoridorWall,
  action: string
): QuoridorWallRefusal | null {
  const other = present(quoridorWall(action), 'quoridorWall(action)');
  if (wall.direction !== other.direction)
    return wall.x === other.x && wall.y === other.y ? 'crossing' : null;
  return sameLineOverlap(wall, other) ? 'overlap' : null;
}

function wallConflict(
  game: Quoridor,
  wall: QuoridorWall
): QuoridorWallRefusal | null {
  for (const action of game.walls) {
    const refusal = conflictWith(wall, action);
    if (refusal !== null) return refusal;
  }
  return null;
}

export function wallRefusal(
  game: Quoridor,
  action: string
): QuoridorWallRefusal | null {
  if (game.winner !== null) return 'finished';
  const wall = quoridorWall(action);
  if (wall === null) return 'outside';
  if (game.remaining[game.turn] === 0) return 'no-walls';
  const conflict = wallConflict(game, wall);
  if (conflict !== null) return conflict;
  const next = { ...game, walls: [...game.walls, action] };
  return game.pawns.every((_, player) =>
    Number.isFinite(quoridorDistance(next, player))
  )
    ? null
    : 'blocks-path';
}

const WALL_DIRECTIONS = ['h', 'v'] as const;

function wallCandidates(): readonly string[] {
  return Array.from({ length: 8 }, (_, row) => row + 1).flatMap((y) =>
    Array.from({ length: 8 }, (_, x) => x).flatMap((x) =>
      WALL_DIRECTIONS.map(
        (direction) => `${String.fromCharCode(97 + x)}${y}${direction}`
      )
    )
  );
}

const WALL_CANDIDATES = wallCandidates();

export function legalQuoridorWalls(game: Quoridor): readonly string[] {
  if (game.winner !== null || game.remaining[game.turn] === 0) return [];
  return WALL_CANDIDATES.filter((action) => wallRefusal(game, action) === null);
}
