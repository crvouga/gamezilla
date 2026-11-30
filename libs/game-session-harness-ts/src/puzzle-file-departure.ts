/** Leaving adding puzzles while the run's game's puzzle file is being saved. */

import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { prepareSavingPuzzleFile } from './puzzle-file-setup';
import { showLoaderPlace } from './puzzle-loader-places';

export const askToLeaveAddingPuzzles = scenarioAction({
  name: 'askToLeaveAddingPuzzles',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    // Back leaves the loader from the place its stage opens on: the hub,
    // or the puzzle file's place while the file is being saved.
    await showLoaderPlace(s, actor, 'load');
    await ui.get(Handles.navBack).tap();
    await s.session.waitForIdle();
  },
});

export const cancelLeavingAddingPuzzles = scenarioAction({
  name: 'cancelLeavingAddingPuzzles',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await ui.get('pending-navigation-stay').tap();
  },
});

export const confirmLeavingAddingPuzzles = scenarioAction({
  name: 'confirmLeavingAddingPuzzles',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await ui.get('pending-navigation-leave').tap();
    await s.session.waitForIdle();
  },
});

export const prepareChoosingPuzzleFileDeparture = scenarioAction({
  name: 'prepareChoosingPuzzleFileDeparture',
  act: async (s, actor: string = 'alice') => {
    await Promise.resolve(prepareSavingPuzzleFile.act(s, actor));
    await Promise.resolve(askToLeaveAddingPuzzles.act(s, actor));
  },
});

export async function readPuzzleFileDeparture(
  s: ProductHarness,
  actor = 'alice'
) {
  const ui = await actorUi(s, actor);
  return {
    followingAddingPuzzles: await ui.get('puzzle-load-content').isVisible(),
    savingPuzzleFile: await ui.get('puzzle-source-saving').isVisible(),
    leavingAddingPuzzles: await ui
      .get('pending-navigation-warning')
      .isVisible(),
  };
}
