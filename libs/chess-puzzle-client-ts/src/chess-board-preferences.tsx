import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';
import type { Accessor } from 'solid-js';

const chess = gamePreferences('chess');

export const FAST_SLIDE_MS = 80;

export const chessCoordinates = chess.toggle('coordinates', {
  title: () => t`Show coordinates`,
  caption: () => t`Letters and numbers that name the squares.`,
  default: true,
});

export const chessLastMove = chess.toggle('last-move', {
  title: () => t`Highlight the last move`,
  caption: () => t`Mark the squares the previous move left and reached.`,
  default: true,
});

export const chessLegalMoves = chess.toggle('legal-moves', {
  title: () => t`Show legal moves`,
  caption: () => t`Mark where a selected piece can go.`,
  default: true,
});

export const chessAutoQueen = chess.toggle('auto-queen', {
  title: () => t`Always promote to a queen`,
  caption: () => t`Skip the choice when a pawn reaches the last rank.`,
  default: false,
});

export const chessAnimation = chess.choice('animation', {
  title: () => t`Piece animation`,
  caption: () => t`How pieces slide to their new squares.`,
  default: 'normal',
  options: [
    { key: 'normal', label: () => t`Normal` },
    { key: 'fast', label: () => t`Fast` },
    { key: 'off', label: () => t`Off` },
  ],
});

export type ChessBoardLook = {
  readonly coordinates: Accessor<boolean>;
  readonly lastMove: Accessor<boolean>;
  readonly legalMoves: Accessor<boolean>;
  readonly autoQueen: Accessor<boolean>;
  readonly animation: Accessor<string>;
};

export function useChessBoardLook(): ChessBoardLook {
  return {
    coordinates: chessCoordinates.use(),
    lastMove: chessLastMove.use(),
    legalMoves: chessLegalMoves.use(),
    autoQueen: chessAutoQueen.use(),
    animation: chessAnimation.use(),
  };
}

export const CLASSROOM_LOOK: ChessBoardLook = {
  coordinates: () => chessCoordinates.default,
  lastMove: () => chessLastMove.default,
  legalMoves: () => chessLegalMoves.default,
  autoQueen: () => chessAutoQueen.default,
  animation: () => chessAnimation.default,
};

export type ChessStaging = {
  readonly animated: boolean;
  readonly moveMs: number | null | undefined;
};

export type ChessSlide = {
  readonly animations: boolean;
  readonly durationMs: number | undefined;
};

export function chessSlide(speed: string, staged: ChessStaging): ChessSlide {
  if (speed === 'off') return { animations: false, durationMs: undefined };
  const own = staged.moveMs ?? undefined;
  if (speed === 'fast')
    return {
      animations: staged.animated,
      durationMs: Math.min(own ?? FAST_SLIDE_MS, FAST_SLIDE_MS),
    };
  return { animations: staged.animated, durationMs: own };
}

export type ChessBoardLookProps = {
  readonly showCoordinates: boolean;
  readonly highlightLastMove: boolean;
  readonly highlightLegalMoves: boolean;
  readonly autoPromoteQueen: boolean;
  readonly animations: boolean;
  readonly animationDurationMs: number | undefined;
};

export function chessBoardLookProps(
  look: ChessBoardLook,
  staged: ChessStaging
): ChessBoardLookProps {
  const slide = chessSlide(look.animation(), staged);
  return {
    showCoordinates: look.coordinates(),
    highlightLastMove: look.lastMove(),
    highlightLegalMoves: look.legalMoves(),
    autoPromoteQueen: look.autoQueen(),
    animations: slide.animations,
    animationDurationMs: slide.durationMs,
  };
}
