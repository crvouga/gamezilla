import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { sunkShipCells } from '@libs/battleship-shared-ts/battleship-intel';
import {
  BATTLESHIP_PREFIX,
  type BattleshipPosition,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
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
import { shipName } from './battleship-copy';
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

/** Blue and Red fleets; under each, the ships it has lost. */
export const battleshipFrame: GameFrame<JSX.Element> = {
  drawOffers: false,
  players: fixedPlayers(2),
  options: [],
  seats: {
    look: (side) => ({ color: side === 'white' ? 1 : 7 }),
    stat: () => null,
    facts: (position, side) => {
      const incoming =
        battle(position).shots[otherSide(requireTwoPlayerSide(side))];
      const ships = [...sunkShipCells(incoming).keys()];
      const first = ships[0];
      if (first === undefined) return [];
      if (ships.length === 1) return [t`${shipName(first)} sunk`];
      const count = ships.length;
      return [t`${count} ships sunk`];
    },
    out: () => false,
  },
  createBoard: boardOnly(BattleshipBoard),
  turnStatus: (position, viewer) => statusText(battle(position), viewer),
  result: (_position, winner) => ({
    scoreLabel: null,
    standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
  }),
};
