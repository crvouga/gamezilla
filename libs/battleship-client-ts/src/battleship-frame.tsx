import { SHIPS } from '@libs/battleship-shared-ts/battleship-board';
import { sunkShipCells } from '@libs/battleship-shared-ts/battleship-intel';
import {
  BATTLESHIP_PREFIX,
  type BattleshipPosition,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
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
  options: [],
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
