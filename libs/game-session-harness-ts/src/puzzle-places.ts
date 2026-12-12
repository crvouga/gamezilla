import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 15_000;

export async function isPuzzleSetupShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return (await actorUi(s, actorId)).get(Handles.chessPuzzleSetup).isVisible();
}

export async function showPuzzleSetup(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.chessPuzzleSetup).isVisible()) return;
  if (await ui.get(Handles.chessPuzzlePlayScreen).isVisible())
    await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
  await ui
    .get(Handles.chessPuzzleSetup)
    .expect.visible({ timeoutMs: WAIT_MS });
}

export async function startPuzzles(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.chessPuzzlePlayScreen).isVisible()) return;
  await ui.get(Handles.chessPuzzleStart).tap({ timeoutMs: WAIT_MS });
  await ui
    .get(Handles.chessPuzzlePlayScreen)
    .expect.visible({ timeoutMs: WAIT_MS });
}
