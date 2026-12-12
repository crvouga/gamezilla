import { chessPositionDraw } from '@libs/chess-game-shared-ts/chess-game';
import {
  CLASSROOM_LOOK,
  chessBoardLookProps,
  useChessBoardLook,
} from '@libs/chess-puzzle-client-ts/chess-board-preferences';
import { ChessStudy } from '@libs/chess-puzzle-client-ts/chess-puzzles-client';
import type { GameClientPresentation } from '@libs/game-menu-client-ts/game-client';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import {
  boardOnly,
  fixedPlayers,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  requireTwoPlayerSide,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { ComponentProps, JSX } from '@solidjs/web';
import type { ChessCoach } from './chess-coach';

const ChessBoard = deferredComponent(
  () => import('@pkgs/chess-board-root-client-ts/chess-board'),
  'ChessBoard'
);

export const loadChessBoard = ChessBoard.preload;

function chessEnding(reason: string): string | undefined {
  const descriptions: Readonly<Record<string, string>> = {
    checkmate: t`By checkmate.`,
    stalemate: t`By stalemate.`,
    'insufficient material': t`Neither side can checkmate.`,
    repetition: t`By repetition.`,
    'fifty moves': t`By the fifty-move rule.`,
  };
  return descriptions[reason];
}

const UCI = /^([a-h][1-8])([a-h][1-8])[qrbn]?$/;
const SQUARE = /^[a-h][1-8]$/;

type BoardMove = NonNullable<ComponentProps<typeof ChessBoard>['lastMove']>;
type BoardSquare = BoardMove['from'];

function isBoardSquare(value: string | undefined): value is BoardSquare {
  return value !== undefined && SQUARE.test(value);
}

export function chessMoveSquares(
  action: string | null | undefined
): BoardMove | null {
  const match = UCI.exec(action ?? '');
  if (match === null) return null;
  const from = match[1];
  const to = match[2];
  if (!isBoardSquare(from) || !isBoardSquare(to)) return null;
  return { from, to };
}

function pointedArrows(
  move: BoardMove | null
): readonly BoardMove[] | undefined {
  return move === null ? undefined : [move];
}

/**
 * Chess as every game screen mounts it: the shared chess board in the
 * game's theme, a move sent as its from and to squares and any promotion,
 * drawn as the player's chess preferences say (a lesson ignores them).
 */
export function ChessGameBoard(
  props: GameBoardProps & {
    readonly classroom?: boolean;
    readonly guide?: BoardMove | null;
    readonly onSelectionChange?: ComponentProps<
      typeof ChessBoard
    >['onSelectionChange'];
  }
): JSX.Element {
  const saved = useChessBoardLook();
  const shown = () =>
    chessBoardLookProps(props.classroom ? CLASSROOM_LOOK : saved, {
      animated: true,
      moveMs: null,
    });
  return (
    <ChessBoard
      fen={props.position}
      fenSyncKey={props.syncKey}
      lastMove={chessMoveSquares(props.lastAction)}
      orientation={requireTwoPlayerSide(props.orientation)}
      onBrowse={props.onBrowse}
      interactive={props.interactive && !props.onBrowse}
      sound={props.sound === false ? false : undefined}
      endSound={false}
      arrival={props.arrival}
      premoves={false}
      {...shown()}
      onSelectionChange={props.onSelectionChange}
      arrows={pointedArrows(props.guide ?? chessMoveSquares(props.suggested))}
      guidancePlacement={props.classroom ? 'after' : undefined}
      guidanceDetail={props.classroom ? 'keyboard' : undefined}
      showGuidance
      onMove={(move) =>
        props.onAction(move.from + move.to + (move.promotion ?? ''))
      }
      dataSet={{ testid: props.testId }}
    />
  );
}
export const chessPresentation: GameClientPresentation = {
  Study: ChessStudy,
  directBoard: true,
  canFlip: true,
  cues: 'board-owned',
  name: () => t`chess`,
  ruleReminder: () =>
    t`In check? Move the king, block the check, or take the attacker.`,
  goal: () => t`Checkmate the other king to win.`,
  coach: async () =>
    (await import('./chess-coach')).chessCoach satisfies ChessCoach,
  Board: ChessGameBoard,
  sideLabel: (side) => (side === 'white' ? t`White` : t`Black`),
  frame: {
    drawOffers: true,
    boardFit: 'square',
    players: fixedPlayers(2),
    options: [],
    seats: lookOnlySeats((side) => ({ mark: side === 'white' ? '○' : '●' })),
    createBoard: boardOnly(ChessGameBoard),
    turnStatus: () => null,
    result: (_position, winner) => ({
      scoreLabel: null,
      standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
    }),
  },
  endingDescription: chessEnding,
  rulesDrawDescription: (position) => {
    const reason = chessPositionDraw(position);
    return reason === null ? undefined : chessEnding(reason);
  },
  timeoutDrawDescription: (side) => {
    const flagged = side === 'white' ? t`White` : t`Black`;
    return t`${flagged} ran out of time, but the other side cannot checkmate.`;
  },
  endingLabel: (reason) => (reason === 'checkmate' ? t`checkmate` : t`draw`),
};
