import type {
  GameRules,
  GameSetups,
  PlayedPosition,
  PrivateSetupRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { FLEET_CELL_COUNT } from './battleship-board';
import {
  acceptFleet,
  type Fleet,
  parseFleet,
  randomFleet,
  shipAt,
} from './battleship-fleet';
import {
  availableRound,
  BATTLESHIP_REASON,
  type BattleshipPosition,
  encodeBattleshipPosition,
  otherSide,
  parseRound,
  readBattleshipPosition,
  replayBattleship,
  roundLabel,
  type Shot,
  shotAction,
  untargetedCells,
} from './battleship-position';
import {
  actionMode,
  changeMode,
  hasPowers,
  keepsTurn,
  POWERS,
  parseProposal,
  roundCells,
  roundProposal,
} from './battleship-rounds';

export const BATTLESHIP_ID = 'battleship';

export function resolveBattleshipShot(
  position: string,
  proposal: string,
  setups: GameSetups
): string | null {
  const battle = readBattleshipPosition(position);
  const request = parseProposal(proposal);
  if (!battle || !request || battle.winner !== null) return null;
  const { round, cell } = request;
  const mode = battle.mode ?? 'classic';
  if (!availableRound(battle, round)) return null;
  const prior = battle.shots[battle.turn];
  const cells = roundCells(round, cell, new Set(prior.map((s) => s.cell)));
  if (!cells.length) return null;
  const fleet = parseFleet(setups[otherSide(battle.turn)]);
  if (!fleet) return null;
  const body = roundOutcomes(fleet, cells, prior);
  return mode === 'classic' ? body : `${mode}/${round}/${body}`;
}
function roundOutcomes(
  fleet: Fleet,
  cells: readonly string[],
  prior: readonly Shot[]
): string {
  const hits = new Set(
    prior.filter((s) => s.outcome !== 'miss').map((s) => s.cell)
  );
  const results: string[] = [];
  for (const at of cells) {
    const ship = shipAt(fleet, at);
    if (ship) hits.add(at);
    const shot: Shot = !ship
      ? { cell: at, outcome: 'miss' }
      : ship.cells.every((c) => hits.has(c))
        ? { cell: at, outcome: 'sunk', ship: ship.ship }
        : { cell: at, outcome: 'hit' };
    results.push(shotAction(shot));
    if (hits.size === FLEET_CELL_COUNT) break;
  }
  return results.join('+');
}
export const battleshipSetupRules: PrivateSetupRules = {
  accept: acceptFleet,
  random: randomFleet,
  resolve: resolveBattleshipShot,
};
function played(
  next: BattleshipPosition,
  action: string,
  position: string,
  history: string
): PlayedPosition {
  return {
    position,
    history,
    turn: next.turn,
    label: roundLabel(action),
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
  configuration: {
    apply(position, choice) {
      const battle = readBattleshipPosition(position);
      if (!battle || battle.actions.length) return null;
      const mode = changeMode(battle.mode ?? 'classic', choice);
      return mode ? encodeBattleshipPosition([], mode) : null;
    },
    restart(position) {
      return encodeBattleshipPosition([], requirePosition(position).mode);
    },
  },
  turnOrder: (position) =>
    keepsTurn(requirePosition(position).mode) ? 'rules' : 'rotation',
  play(position, action) {
    const battle = readBattleshipPosition(position);
    if (!battle || battle.winner || !parseRound(action)) return null;
    const actions = [...battle.actions, action];
    const nextPosition = encodeBattleshipPosition(
      actions,
      battle.mode ?? 'classic'
    );
    const next = readBattleshipPosition(nextPosition);
    return next ? played(next, action, nextPosition, actions.join(',')) : null;
  },
  replay(actions, ply) {
    const mode = actionMode(actions[0] ?? '');
    const battle = replayBattleship(actions.slice(0, ply), mode);
    if (!battle) throw new Error('Invalid Battleship action history');
    return encodeBattleshipPosition(battle.actions, mode);
  },
  legal(position) {
    const battle = readBattleshipPosition(position);
    if (!battle) return [];
    const cells = untargetedCells(battle);
    if (!hasPowers(battle.mode)) return cells;
    const available = POWERS.filter(
      (round) => !battle.spent?.[battle.turn].includes(round)
    );
    return [
      ...cells,
      ...available.flatMap((round) =>
        cells.map((cell) => roundProposal(round, cell))
      ),
    ];
  },
  canWin: (position, side) => {
    const winner = requirePosition(position).winner;
    return winner === null || winner === side;
  },
  moves(position) {
    const { actions, mode } = requirePosition(position);
    return actions.map((action, index) => ({
      label: roundLabel(action),
      before: encodeBattleshipPosition(actions.slice(0, index), mode),
      after: encodeBattleshipPosition(actions.slice(0, index + 1), mode),
    }));
  },
};
