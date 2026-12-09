import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  GameRules,
  GameSetups,
  PlayedPosition,
  PrivateSetupRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { isCell } from './battleship-board';
import {
  acceptFleet,
  parseFleet,
  randomFleet,
  shipAt,
} from './battleship-fleet';
import {
  advanceBattleship,
  BATTLESHIP_PREFIX,
  BATTLESHIP_REASON,
  type BattleshipPosition,
  encodeBattleshipPosition,
  otherSide,
  parseShotAction,
  readBattleshipPosition,
  replayBattleship,
  type Shot,
  shotAction,
  shotLabel,
  untargetedCells,
} from './battleship-position';

export const BATTLESHIP_ID = 'battleship';

export function resolveBattleshipShot(
  position: string,
  proposal: string,
  setups: GameSetups
): string | null {
  const battle = readBattleshipPosition(position);
  if (battle === null || battle.winner !== null || !isCell(proposal))
    return null;
  if (battle.shots[battle.turn].some((shot) => shot.cell === proposal))
    return null;
  const fleet = parseFleet(setups[otherSide(battle.turn)]);
  if (fleet === null) return null;
  const ship = shipAt(fleet, proposal);
  if (ship === null) return shotAction({ cell: proposal, outcome: 'miss' });
  const hit = new Set(
    battle.shots[battle.turn]
      .filter((shot) => shot.outcome !== 'miss')
      .map((shot) => shot.cell)
  );
  const sinks = ship.cells.every((cell) => cell === proposal || hit.has(cell));
  return shotAction(
    sinks
      ? { cell: proposal, outcome: 'sunk', ship: ship.ship }
      : { cell: proposal, outcome: 'hit' }
  );
}
export const battleshipSetupRules: PrivateSetupRules = {
  accept: acceptFleet,
  random: randomFleet,
  resolve: resolveBattleshipShot,
};
function played(
  next: BattleshipPosition,
  shot: Shot,
  nextPosition: string,
  history: string
): PlayedPosition {
  return {
    position: nextPosition,
    history,
    turn: next.turn,
    label: shotLabel(shot),
    winner: next.winner,
    reason: next.winner === null ? null : BATTLESHIP_REASON,
  };
}
function requirePosition(position: string): BattleshipPosition {
  const battle = readBattleshipPosition(position);
  if (battle === null) throw new Error('Invalid Battleship position');
  return battle;
}
export const battleshipRules: GameRules = {
  id: BATTLESHIP_ID,
  setup: battleshipSetupRules,
  recognizes: (position) => readBattleshipPosition(position) !== null,
  initial: () => encodeBattleshipPosition([]),
  play(position, action) {
    const battle = readBattleshipPosition(position);
    const shot = parseShotAction(action);
    if (battle === null || shot === null || battle.winner !== null) return null;
    const history =
      position.length === BATTLESHIP_PREFIX.length
        ? action
        : `${position.slice(BATTLESHIP_PREFIX.length)},${action}`;
    const nextPosition = BATTLESHIP_PREFIX + history;
    const next = advanceBattleship(battle, action, nextPosition);
    return next === null ? null : played(next, shot, nextPosition, history);
  },
  replay(actions, ply) {
    const battle = replayBattleship(actions.slice(0, ply));
    if (battle === null) throw new Error('Invalid Battleship action history');
    return encodeBattleshipPosition(battle.actions);
  },
  legal: (position) => {
    const battle = readBattleshipPosition(position);
    return battle === null ? [] : untargetedCells(battle);
  },
  canWin: (position, side) => {
    const winner = requirePosition(position).winner;
    return winner === null || winner === side;
  },
  moves(position) {
    const { actions } = requirePosition(position);
    return actions.map((action, index) => ({
      label: shotLabel(
        present(parseShotAction(action), 'parseShotAction(action)')
      ),
      before: encodeBattleshipPosition(actions.slice(0, index)),
      after: encodeBattleshipPosition(actions.slice(0, index + 1)),
    }));
  },
};
