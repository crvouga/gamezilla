import {
  type BattleshipPosition,
  parseRound,
  type Shot,
  strongestShot,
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

export function statusText(
  battle: BattleshipPosition,
  viewer: GameSide | null,
  nameOf: (side: GameSide) => string | null = () => null
): string {
  const { turn, winner } = battle;
  const named = (side: GameSide): string => nameOf(side) ?? sideName(side);
  const action = battle.actions.at(-1);
  const shot = action === undefined ? null : strongestShot(action);
  if (shot === null)
    return turnSentence({ turn, winner, viewer, nameOf: named });
  if (winner === null) {
    return ongoingStatus(battle, viewer, shot, nameOf);
  }
  const shooter: GameSide =
    battle.lastMover ?? (battle.actions.length % 2 === 1 ? 'white' : 'black');
  const fired = shotSentence(shot, shooter === viewer ? null : named(shooter));
  return `${fired} ${turnSentence({ turn, winner, viewer, nameOf: named })}`;
}

function ongoingStatus(
  battle: BattleshipPosition,
  viewer: GameSide | null,
  shot: Shot,
  nameOf: (side: GameSide) => string | null
): string {
  const { turn } = battle;
  const action = battle.actions.at(-1);
  const next =
    viewer === turn
      ? battle.lastMover === turn
        ? t`Go again.`
        : ownTurn()
      : otherTurn(turn, nameOf);
  const round = action ? parseRound(action) : null;
  if (round && round.round !== 'single') {
    const hits = round.shots.filter((s) => s.outcome !== 'miss').length;
    const total = round.shots.length;
    const sunk = round.shots.filter((s) => s.outcome === 'sunk').length;
    return sunk
      ? t`${hits}/${total} hits · ${sunk} sunk. ${next}`
      : t`${hits}/${total} hits. ${next}`;
  }
  return `${shotOutcome(shot)} ${next}`;
}
