/** The states a scenario starts the run's game's puzzle file from. */

import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import {
  choosePuzzleFile,
  controlPuzzleFileCheck,
  controlPuzzleFileSave,
  reopenPuzzleFile,
  saveChosenPuzzleFile,
} from './puzzle-file-actions';
import { followOtherPuzzleEnvironment } from './puzzle-import-environments';
import { showLoaderPlace } from './puzzle-loader-places';
import { noSavedPuzzleFile } from './puzzle-source-ui';

export const prepareChosenPuzzleFile = scenarioAction({
  name: 'prepareChosenPuzzleFile',
  act: async (s, invalid: boolean = false, actor: string = 'alice') => {
    await Promise.resolve(noSavedPuzzleFile.act(s));
    await Promise.resolve(choosePuzzleFile.act(s, invalid, actor));
  },
});

export const prepareSavingPuzzleFile = scenarioAction({
  name: 'prepareSavingPuzzleFile',
  act: async (s, actor: string = 'alice') => {
    await Promise.resolve(prepareChosenPuzzleFile.act(s, false, actor));
    await Promise.resolve(followOtherPuzzleEnvironment.act(s));
    await Promise.resolve(controlPuzzleFileSave.act(s, 'hold', actor));
    await Promise.resolve(saveChosenPuzzleFile.act(s, actor));
  },
});

/** Alice's loader checks for the saved puzzle file, its answer held. */
export const beginCheckingPuzzleFile = scenarioAction({
  name: 'beginCheckingPuzzleFile',
  act: async (s) => {
    await Promise.resolve(controlPuzzleFileCheck.act(s, 'hold'));
    const ui = await actorUi(s, 'alice');
    await showLoaderPlace(s, 'alice', 'source');
    if (await ui.get('puzzle-source-checking').isVisible()) return;
    if (await ui.get('puzzle-source-recheck').isVisible())
      await ui.get('puzzle-source-recheck').tap();
    else await Promise.resolve(reopenPuzzleFile.act(s));
  },
});
