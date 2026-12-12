import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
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
  await ui.get(Handles.chessPuzzleSetup).expect.visible({ timeoutMs: WAIT_MS });
}

export async function requestPuzzleStart(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const start = ui.get(Handles.chessPuzzleStart);
  const play = ui.get(Handles.chessPuzzlePlayScreen);
  const ready = await pollUntil(
    s,
    async () => {
      if (await play.isVisible()) return 'done';
      const stage = await ui
        .get(Handles.chessPuzzleSetup)
        .attribute('data-stage');
      if (stage !== null && stage !== 'ready' && stage !== 'loading')
        return 'done';
      return (await start.isVisible()) &&
        (await start.attribute('disabled')) === null
        ? 'ready'
        : null;
    },
    { maxMs: WAIT_MS, description: 'puzzles ready to start' }
  );
  if (ready === 'done') return false;
  await start.tap({ timeoutMs: WAIT_MS });
  return true;
}

export async function startPuzzles(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  if (!(await requestPuzzleStart(s, actorId))) return;
  const ui = await actorUi(s, actorId);
  await ui
    .get(Handles.chessPuzzlePlayScreen)
    .expect.visible({ timeoutMs: WAIT_MS });
}
