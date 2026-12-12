import {
  type BattleshipPosition,
  parseShotAction,
  type Shot,
} from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  shipName,
  shotSentence,
  sideName,
  turnSentence,
} from './battleship-copy';

function shotOutcome(shot: Shot): string {
  const cell = shot.cell.toUpperCase();
  if (shot.outcome === 'miss') return t`Missed at ${cell}.`;
  if (shot.outcome === 'hit' || shot.ship === undefined)
    return t`Hit at ${cell}.`;
  return t`${shipName(shot.ship)} sunk.`;
}
function ownTurn(): string {
  return t`Your turn.`;
}
function otherTurn(
  turn: GameSide,
  nameOf: (side: GameSide) => string | null
): string {
  const name = nameOf(turn);
  if (name !== null) return t`${name} to fire.`;
  return turn === 'white' ? t`Blue to fire.` : t`Red to fire.`;
}

/**
 * The frame's turn line. Players are named as the seats name them
 * (`nameOf`), like every other board's turn line; a side with no known
 * player falls back to its fleet colour.
 */
export function statusText(
  battle: BattleshipPosition,
  viewer: GameSide | null,
  nameOf: (side: GameSide) => string | null = () => null
): string {
  const { turn, winner } = battle;
  const named = (side: GameSide): string => nameOf(side) ?? sideName(side);
  const action = battle.actions.at(-1);
  const shot = action === undefined ? null : parseShotAction(action);
  if (shot === null)
    return turnSentence({ turn, winner, viewer, nameOf: named });
  if (winner === null) {
    const next = viewer === turn ? ownTurn() : otherTurn(turn, nameOf);
    return `${shotOutcome(shot)} ${next}`;
  }
  const shooter: GameSide = battle.actions.length % 2 === 1 ? 'white' : 'black';
  const fired = shotSentence(shot, shooter === viewer ? null : named(shooter));
  return `${fired} ${turnSentence({ turn, winner, viewer, nameOf: named })}`;
}
