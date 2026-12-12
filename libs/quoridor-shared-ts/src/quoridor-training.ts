import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  decodeQuoridor,
  encodeQuoridor,
  playQuoridor,
  replayQuoridor,
  wallRefusal,
} from './quoridor';
import { chooseQuoridorAction } from './quoridor-bot';
import {
  QUORIDOR_DIRECTIONS,
  type Quoridor,
  type QuoridorMode,
  quoridorConnected,
  quoridorDistance,
  quoridorNeighbor,
} from './quoridor-geometry';

export type RouteTrial = 'detour' | 'defense' | 'race';

const STARTS = {
  classic: {
    detour: 'e2 e8 d2 e7 c2 d6v',
    defense: 'd1 e8 d2 e7 d3 e6 d4 e5 d5 e4 d6 e3 d7 e2 d1v a1h',
    race: '',
  },
  hill: {
    detour: 'e2 b5 e8 h5 e3 c5 e7 g5 d5v c6 e6 g4 a1h d6 e7 g3',
    defense: 'e2 b5 e8 h5 e3 c5 e7 g5 d1h d5 e8 h5',
    race: 'e5h d5v e4v e3h',
  },
} as const;

export function trialStart(mode: QuoridorMode, trial: RouteTrial): Quoridor {
  const line = STARTS[mode][trial];
  return replayQuoridor(mode, line ? line.split(' ') : []);
}

export function routeSquares(
  game: Quoridor,
  player: number
): ReadonlySet<number> {
  const start = present(game.pawns[player], 'route origin');
  const path = new Set([start]);
  for (const cell of path) {
    const remaining = quoridorDistance(game, player, cell);
    if (remaining === 0) continue;
    for (const [dx, dy] of QUORIDOR_DIRECTIONS) {
      const next = quoridorNeighbor(cell, dx, dy);
      if (
        next !== null &&
        !path.has(next) &&
        quoridorConnected(game.walls, cell, next) &&
        quoridorDistance(game, player, next) === remaining - 1
      )
        path.add(next);
    }
  }
  return path;
}

export function routePreview(game: Quoridor, wall: string | null): Quoridor {
  return wall && wallRefusal(game, wall) === null
    ? { ...game, walls: [...game.walls, wall] }
    : game;
}

export function detourSolved(before: Quoridor, after: Quoridor): boolean {
  const north = before.mode === 'hill' ? 2 : 1;
  return (
    after.walls.length === before.walls.length + 1 &&
    before.pawns.every((_, i) => {
      const delay = quoridorDistance(after, i) - quoridorDistance(before, i);
      return i === north
        ? delay >= (before.mode === 'hill' ? 4 : 2)
        : delay === 0;
    })
  );
}

export function raceLimit(mode: QuoridorMode, trial: RouteTrial): number {
  if (trial === 'defense') return 3;
  return mode === 'hill' ? 5 : 9;
}

export function trialRounds(game: Quoridor, start: Quoridor): number {
  return Math.ceil(
    (game.actions.length - start.actions.length) / game.pawns.length
  );
}

function replyRound(game: Quoridor): Quoridor | null {
  let next = game;
  for (let seat = 1; seat < game.pawns.length && next.winner === null; seat++) {
    const action = chooseQuoridorAction(next, 'easy', () => 0);
    if (action === null) return null;
    const reply = playQuoridor(next, action);
    if (!reply) return null;
    next = reply;
  }
  return next;
}

function validTurn(start: Quoridor, game: Quoridor, trial: RouteTrial) {
  return (
    game.mode === start.mode &&
    game.turn === 0 &&
    game.winner === null &&
    start.actions.every((move, i) => game.actions[i] === move) &&
    trialRounds(game, start) <
      (trial === 'detour' ? 1 : raceLimit(game.mode, trial))
  );
}

export function trialAction(
  start: Quoridor,
  trial: RouteTrial,
  position: string,
  action: string
): string | null {
  const game = decodeQuoridor(position);
  if (!validTurn(start, game, trial)) return null;
  const rounds = trialRounds(game, start);
  if (action === 'undo' && rounds > 0 && trial !== 'detour')
    return encodeQuoridor(
      replayQuoridor(
        game.mode,
        game.actions,
        game.actions.length - game.pawns.length
      )
    );
  const next = playQuoridor(game, action);
  if (!next) return null;
  if (trial === 'detour')
    return detourSolved(game, next) ? encodeQuoridor(next) : null;
  return finishRound(next, rounds, raceLimit(game.mode, trial));
}

function finishRound(
  next: Quoridor,
  rounds: number,
  limit: number
): string | null {
  if (next.winner === 0) return encodeQuoridor(next);
  if (rounds + 1 >= limit) return null;
  const replied = replyRound(next);
  return replied && replied.winner === null ? encodeQuoridor(replied) : null;
}
