import { SHIPS } from '@libs/battleship-shared-ts/battleship-board';
import { sunkShipCells } from '@libs/battleship-shared-ts/battleship-intel';
import {
  BATTLESHIP_PREFIX,
  type BattleshipPosition,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import {
  hasPowers,
  keepsTurn,
} from '@libs/battleship-shared-ts/battleship-rounds';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import {
  boardOnly,
  fixedPlayers,
  type GameFrame,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import {
  requireTwoPlayerSide,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { statusText } from './battleship-status';

const BattleshipBoard = deferredComponent(
  () => import('./battleship-board'),
  'BattleshipBoard'
);

function battle(position: string): BattleshipPosition {
  return (
    readBattleshipPosition(position) ??
    decodeBattleshipPosition(BATTLESHIP_PREFIX)
  );
}

export const battleshipFrame: GameFrame<JSX.Element> = {
  drawOffers: false,
  players: fixedPlayers(2),
  options: [
    {
      kind: 'choice',
      id: 'turns',
      label: () => t`Turn rule`,
      default: 'alternate',
      options: [
        { value: 'alternate', label: () => t`One round per turn` },
        { value: 'streak', label: () => t`Play again on a hit` },
      ],
      read: (position) =>
        keepsTurn(battle(position).mode) ? 'streak' : 'alternate',
      encode: (value) => value,
    },
    {
      kind: 'choice',
      id: 'rounds',
      label: () => t`Power-ups`,
      default: 'powers-off',
      options: [
        { value: 'powers-off', label: () => t`Off` },
        { value: 'powers-on', label: () => t`Arcade · one of each` },
      ],
      read: (position) =>
        hasPowers(battle(position).mode) ? 'powers-on' : 'powers-off',
      encode: (value) => value,
    },
  ],
  seats: {
    look: (side) => ({ color: side === 'white' ? 1 : 7 }),
    stat: (position, side) => {
      const incoming =
        battle(position).shots[otherSide(requireTwoPlayerSide(side))];
      return {
        label: t`Ships`,
        value: String(SHIPS.length - sunkShipCells(incoming).size),
      };
    },
    facts: () => [],
    out: () => false,
  },
  createBoard: boardOnly(BattleshipBoard),
  turnStatus: (position, viewer, _committed, nameOf) =>
    statusText(battle(position), viewer, nameOf),
  result: (_position, winner) => ({
    scoreLabel: null,
    standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
  }),
};
