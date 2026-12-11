import {
  decodeQuoridor,
  quoridorMustPass,
} from '@libs/quoridor-shared-ts/quoridor';
import { QUORIDOR_SIDES } from '@libs/quoridor-shared-ts/quoridor-rules';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import {
  boardOnly,
  type FrameBoardPaint,
  fixedPlayers,
  type GameFrame,
  type GamePlayerName,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { PAWN_GLYPHS, quoridorPlayerName } from './quoridor-board-cells';

const QuoridorBoard = deferredComponent(
  () => import('./quoridor-board'),
  'QuoridorBoard'
);

const PAWN_PAINTS: readonly FrameBoardPaint[] = [
  'pawn-one',
  'pawn-two',
  'pawn-three',
  'pawn-four',
];

const playerOf = (side: GameSide) => QUORIDOR_SIDES.indexOf(side);

function quoridorTurnStatus(
  position: string,
  viewer: GameSide | null,
  _committed: readonly GameSide[],
  nameOf: GamePlayerName
): string | null {
  const game = decodeQuoridor(position);
  if (game.winner !== null) return null;
  const yours = viewer !== null && playerOf(viewer) === game.turn;
  const side = QUORIDOR_SIDES[game.turn];
  const name =
    (side === undefined ? null : nameOf(side)) ??
    quoridorPlayerName(game, game.turn);
  if (quoridorMustPass(game))
    return yours
      ? t`No pawn move or wall is legal. Pass your turn.`
      : t`${name} must pass: no pawn move or wall is legal.`;
  if (!yours) return t`${name} to move.`;
  if (game.mode === 'hill') return t`Your turn. Reach the hill.`;
  const row = game.turn === 0 ? '9' : '1';
  return t`Your turn. Reach row ${row}.`;
}

export function quoridorFrame(hill: boolean): GameFrame<JSX.Element> {
  const sides = hill ? QUORIDOR_SIDES : QUORIDOR_SIDES.slice(0, 2);
  return {
    drawOffers: true,
    boardWorkspace: true,
    players: fixedPlayers(hill ? 4 : 2),
    options: [],
    seats: {
      look: (side) => ({
        color: PAWN_PAINTS[playerOf(side)] ?? 'pawn-one',
        mark: PAWN_GLYPHS[playerOf(side)] ?? '',
      }),
      stat: (position, side) => ({
        label: t`Walls`,
        value: String(decodeQuoridor(position).remaining[playerOf(side)] ?? 0),
      }),
      facts: () => [],
      out: () => false,
    },
    createBoard: boardOnly(QuoridorBoard),
    turnStatus: quoridorTurnStatus,
    result: (_position, winner) => ({
      scoreLabel: null,
      standings: standingsFromWinner(winner, sides),
    }),
  };
}
