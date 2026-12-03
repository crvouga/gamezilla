import { readPuzzleBoardProbe } from '@libs/chess-puzzle-harness-ts/chess-puzzle-solve-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { ChessBoardProbe } from '@pkgs/chess-board-core-shared-ts/probe';
import { readGameSessionBoardProbe } from './chess-game-session-board';

export async function readShownChessBoard(
  s: ProductHarness,
  actor: string
): Promise<ChessBoardProbe | null> {
  return (
    (await readGameSessionBoardProbe(s, actor)) ??
    (await readPuzzleBoardProbe(s, actor))
  );
}

export async function readShownChessPromotion(
  s: ProductHarness,
  actor: string
): Promise<ChessBoardProbe['promotion']> {
  return (await readShownChessBoard(s, actor))?.promotion ?? null;
}
