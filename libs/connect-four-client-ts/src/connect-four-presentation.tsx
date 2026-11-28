import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { decodeConnectFour } from '@libs/connect-four-shared-ts/connect-four';
import type { GameClientPresentation } from '@libs/game-menu-client-ts/game-client';
import { t } from '@lingui/core/macro';
import {
  boardOnly,
  fixedPlayers,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { TWO_PLAYER_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';

const ConnectFourBoard = deferredComponent(
  () => import('./connect-four-board'),
  'ConnectFourBoard'
);

/**
 * Connect Four as every game screen mounts it: the drop board, with a
 * column drop sent as the action naming that column.
 */
export function ConnectFourGameBoard(props: GameBoardProps): JSX.Element {
  return (
    <ConnectFourBoard
      position={props.position}
      interactive={props.interactive}
      drawToAnswer={props.drawToAnswer === true}
      testId={props.testId}
      onDrop={(column) => props.onAction(String(column))}
    />
  );
}
/** A full board without four in a row, as every result names that draw. */
const fullBoard = () => t`The board filled up without four in a row.`;

/** Whether `position` is the full board the rules draw. */
function filledUp(position: string): boolean {
  try {
    return decodeConnectFour(position).result === 3;
  } catch {
    return false;
  }
}

export const connectFourPresentation: GameClientPresentation = {
  canFlip: false,
  name: () => t`Connect Four`,
  goal: () => t`Line up four discs in a row before your opponent does.`,
  Board: ConnectFourGameBoard,
  sideLabel: (side) => (side === 'white' ? t`Red circle` : t`Yellow diamond`),
  // A move is its column's number: the record says so beside it.
  moveHeading: () => t`Column`,
  frame: {
    // Seven 44px columns at 320px need a 4px page edge below 360px only.
    compactInset: 'narrowest',
    // The first turn as the record writes it, so a phone's empty record
    // already has that turn's height and the board never moves on move 1.
    firstTurnSample: [
      { label: '4', look: { color: 'disc-one', mark: '●' } },
      { label: '4', look: { color: 'disc-two', mark: '◆' } },
    ],
    drawOffers: true,
    players: fixedPlayers(2),
    options: [],
    // The disc each side drops: the board's own disc paint, so the seat
    // matches its discs in every theme, and its shape.
    seats: lookOnlySeats((side) =>
      side === 'white'
        ? { color: 'disc-one', mark: '●' }
        : { color: 'disc-two', mark: '◆' }
    ),
    createBoard: boardOnly(ConnectFourGameBoard),
    turnStatus: () => null,
    result: (_position, winner) => ({
      scoreLabel: null,
      standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
    }),
  },
  endingDescription: (reason) => {
    const descriptions: Readonly<Record<string, string>> = {
      'four in a row': t`Four in a row.`,
      'full board': fullBoard(),
    };
    return descriptions[reason];
  },
  rulesDrawDescription: (position) =>
    filledUp(position) ? fullBoard() : undefined,
  timeoutDrawDescription: (side) => {
    const flagged = side === 'white' ? t`Red circle` : t`Yellow diamond`;
    return t`${flagged} ran out of time, but the other side cannot win.`;
  },
  endingLabel: (reason) =>
    reason === 'four in a row' ? t`four in a row` : t`full board`,
};
