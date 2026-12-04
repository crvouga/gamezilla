import { readPuzzleOnBoard } from '@libs/game-session-harness-ts/puzzle-probe';
import { moveOnToNextPuzzle } from '@libs/game-session-harness-ts/puzzle-screen';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorIds } from '@libs/harness-ts/observations';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';

type NextPuzzleModel = {
  readonly previousIdByActorId: Readonly<Record<string, string>>;
};

async function assertPuzzleChanged(
  s: ProductHarness,
  model: NextPuzzleModel,
  actorId: string
): Promise<void> {
  const puzzleId = await readPuzzleOnBoard(s, actorId);
  if (puzzleId === null) return;
  const previous = model.previousIdByActorId[actorId];
  if (previous !== undefined && puzzleId === previous) {
    throw new Error(
      `next puzzle must differ (actor=${actorId}, id=${puzzleId})`
    );
  }
}

export const nextPuzzleDifferent = defineProperty({
  name: 'nextPuzzleDifferent',
  setup: (): NextPuzzleModel => ({ previousIdByActorId: {} }),
  check: async (s: ProductHarness, model, action) => {
    const previousIdByActorId = { ...model.previousIdByActorId };

    const movedActorId = moveOnToNextPuzzle.is(action)
      ? action.args[0]
      : undefined;
    if (typeof movedActorId === 'string') {
      await assertPuzzleChanged(s, model, movedActorId);
    }

    for (const actorId of actorIds(s)) {
      const puzzleId = await readPuzzleOnBoard(s, actorId);
      if (puzzleId !== null) previousIdByActorId[actorId] = puzzleId;
    }
    return { previousIdByActorId };
  },
});
