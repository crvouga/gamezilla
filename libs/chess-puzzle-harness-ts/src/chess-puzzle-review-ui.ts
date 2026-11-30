import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { ChessBoardFlows } from '@pkgs/chess-board-core-shared-ts/flows';

export async function readRenderedPuzzleReviewBoard(
  s: ProductHarness,
  actorId: string
) {
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.chessPuzzleBoardFrame).layout();
  await ui.get(Handles.chessPuzzleReviewBoard).layout();
  return new ChessBoardFlows(ui, Handles.chessPuzzleReviewBoard).readProbe();
}
