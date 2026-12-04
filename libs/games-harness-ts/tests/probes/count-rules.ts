import type {
  GameRules,
  GameSide,
  PlayedPosition,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  requireTwoPlayerSide,
  type TwoPlayerSide,
} from '@pkgs/turn-game-shared-ts/game-rules';

export type CountGame = {
  readonly id: string;
  readonly steps: Readonly<Record<string, number>>;
  readonly finish: number;
  readonly singlePlayer?: boolean;
  readonly next: (count: number, mover: GameSide) => GameSide;
  readonly ending: (mover: GameSide) => {
    readonly winner: GameSide;
    readonly reason: string;
  };
};

export const otherSide = (side: GameSide): TwoPlayerSide =>
  requireTwoPlayerSide(side) === 'white' ? 'black' : 'white';

type CountPosition = { readonly count: number; readonly mover: GameSide };

function parsePosition(
  game: CountGame,
  position: string
): CountPosition | null {
  const match = new RegExp(`^${game.id}:(\\d+)([wb])$`).exec(position);
  const count = Number(match?.[1]);
  if (match === null || count > game.finish) return null;
  const mover: GameSide = match[2] === 'w' ? 'white' : 'black';
  if (game.singlePlayer && mover === 'black') return null;
  return { count, mover };
}

function showPosition(game: CountGame, count: number, mover: GameSide): string {
  return `${game.id}:${String(count)}${mover === 'white' ? 'w' : 'b'}`;
}

function legalActions(game: CountGame, position: string): readonly string[] {
  const at = parsePosition(game, position);
  if (at === null || at.count >= game.finish) return [];
  return Object.keys(game.steps).filter(
    (action) => at.count + (game.steps[action] ?? 0) <= game.finish
  );
}

function playAction(
  game: CountGame,
  position: string,
  action: string,
  history: string
): PlayedPosition | null {
  const at = parsePosition(game, position);
  if (at === null || !legalActions(game, position).includes(action))
    return null;
  const count = at.count + (game.steps[action] ?? 0);
  const ended = count === game.finish ? game.ending(at.mover) : null;
  const turn = game.next(count, at.mover);
  return {
    position: showPosition(game, count, turn),
    history: history === '' ? action : `${history} ${action}`,
    turn,
    label: `${action} to ${String(count)}`,
    winner: ended?.winner ?? null,
    reason: ended?.reason ?? null,
  };
}

function trailOf(
  game: CountGame,
  actions: readonly string[]
): PlayedPosition[] {
  const initial = showPosition(game, 0, 'white');
  const played: PlayedPosition[] = [];
  for (const action of actions) {
    const before = played.at(-1);
    const next = playAction(game, before?.position ?? initial, action, '');
    if (next === null) throw new Error(`${game.id}: ${action} is refused`);
    played.push(next);
  }
  return played;
}

export function countRules(game: CountGame): GameRules {
  const initial = showPosition(game, 0, 'white');
  return {
    id: game.id,
    recognizes: (position) => parsePosition(game, position) !== null,
    initial: () => initial,
    play: (position, action, history) =>
      playAction(game, position, action, history),
    replay: (actions, ply) =>
      trailOf(game, actions.slice(0, ply)).at(-1)?.position ?? initial,
    legal: (position) => legalActions(game, position),
    canWin: (_position, side) => !game.singlePlayer || side === 'white',
    moves: (_position, _history, actions) =>
      trailOf(game, actions).map((played, ply, all) => ({
        label: played.label,
        before: all[ply - 1]?.position ?? initial,
        after: played.position,
      })),
  };
}
