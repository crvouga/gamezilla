import {
  askToStopPuzzleLoading,
  cancelStoppingPuzzleLoading,
  checkPuzzleFileAgain,
  choosePuzzleFile,
  confirmStoppingPuzzleLoading,
  controlPuzzleFileCheck,
  controlPuzzleFileSave,
  finishSavingChosenPuzzleFile,
  reopenPuzzleFile,
  saveChosenPuzzleFile,
} from '@libs/game-session-harness-ts/puzzle-file-actions';
import {
  beginCheckingPuzzleFile,
  prepareChosenPuzzleFile,
  prepareSavingPuzzleFile,
} from '@libs/game-session-harness-ts/puzzle-file-setup';
import {
  followOtherPuzzleEnvironment,
  saveFirstPuzzleFileElsewhere,
} from '@libs/game-session-harness-ts/puzzle-import-environments';
import {
  inspectPuzzleSource,
  seedSavedPuzzleFile,
} from '@libs/game-session-harness-ts/puzzle-source-ui';
import { partition } from '@libs/harness-ts/actions';
import { Given, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { SEEN_FILE } from './puzzle-file-world';

Given('{actor} is checking for the saved puzzle file', (w) =>
  w.s.apply(beginCheckingPuzzleFile)
);

Given('checking for the saved puzzle file has not finished', async (w) => {
  await w.s.apply(controlPuzzleFileCheck, 'hold');
  await w.s.apply(reopenPuzzleFile);
});
Given('checking for the saved puzzle file fails', async (w) => {
  await w.s.apply(controlPuzzleFileCheck, 'fail');
  await w.s.apply(checkPuzzleFileAgain);
});
Given(
  '{actor} could not check for the saved puzzle file',
  async (w, actor: Actor) => {
    await w.s.apply(controlPuzzleFileCheck, 'fail', actor);
    await w.s.apply(reopenPuzzleFile, actor);
    await w.s.apply(controlPuzzleFileCheck, null, actor);
  }
);
Given('checking for the saved puzzle file keeps failing', async (w) => {
  await w.s.apply(controlPuzzleFileCheck, 'fail');
  await w.s.apply(reopenPuzzleFile);
});
Given('{actor} has seen the saved puzzle file', async (w, actor: Actor) => {
  await w.s.apply(seedSavedPuzzleFile);
  w.memo.set(SEEN_FILE, (await inspectPuzzleSource(w.s, actor)).filename);
});
Given('{actor} has no previous puzzle file check', async (w, actor: Actor) => {
  await w.s.apply(controlPuzzleFileCheck, 'hold', actor);
  await w.s.apply(reopenPuzzleFile, actor);
});
Given(
  '{actor} could not check for the saved puzzle file while offline',
  async (w, actor: Actor) => {
    await w.s.apply(partition, actor);
  }
);
Given('{actor} has chosen the first puzzle file', async (w, actor: Actor) => {
  await w.s.apply(prepareChosenPuzzleFile, false, actor);
});
Given('{actor} is saving the first puzzle file', async (w, actor: Actor) => {
  await w.s.apply(prepareSavingPuzzleFile, actor);
});
Given(
  '{actor} started saving a puzzle file before any file was saved',
  async (w, actor: Actor) => {
    await w.s.apply(prepareSavingPuzzleFile, actor);
  }
);
Given(
  'the team has since saved a puzzle file in another environment',
  async (w) => {
    await w.s.apply(saveFirstPuzzleFileElsewhere);
  }
);
Given(
  '{actor} has chosen a file that is not a puzzle file for the game',
  async (w, actor: Actor) => {
    await w.s.apply(prepareChosenPuzzleFile, true, actor);
  }
);
Given(
  '{actor} failed to save the chosen puzzle file',
  async (w, actor: Actor) => {
    await w.s.apply(prepareSavingPuzzleFile, actor);
    await w.s.apply(controlPuzzleFileSave, 'fail', actor);
    await w.s.apply(controlPuzzleFileSave, null, actor);
  }
);
Given(
  '{actor} is being asked to confirm stopping the puzzle file save',
  async (w, actor: Actor) => {
    await w.s.apply(prepareSavingPuzzleFile, actor);
    await w.s.apply(askToStopPuzzleLoading, actor);
  }
);
When('checking for the saved puzzle file finishes', async (w) => {
  await w.s.apply(controlPuzzleFileCheck, null);
});
When(
  '{actor} checks for the saved puzzle file again',
  async (w, actor: Actor) => {
    await w.s.apply(checkPuzzleFileAgain, actor);
  }
);
When('{actor} chooses a puzzle file', async (w, actor: Actor) => {
  await w.s.apply(choosePuzzleFile, false, actor);
});
When(
  '{actor} starts saving the chosen puzzle file',
  async (w, actor: Actor) => {
    await w.s.apply(controlPuzzleFileSave, 'hold', actor);
    await w.s.apply(saveChosenPuzzleFile, actor);
  }
);
When("saving {actor}'s puzzle file finishes", async (w, actor: Actor) => {
  await w.s.apply(controlPuzzleFileSave, null, actor);
});
When("saving {actor}'s puzzle file fails", async (w, actor: Actor) => {
  await w.s.apply(controlPuzzleFileSave, 'fail', actor);
});
When('{actor} saves the chosen file', async (w, actor: Actor) => {
  await w.s.apply(finishSavingChosenPuzzleFile, actor);
});
When('{actor} saves the chosen puzzle file again', async (w, actor: Actor) => {
  await w.s.apply(saveChosenPuzzleFile, actor);
});
When('{actor} tries to save a puzzle file', async (w, actor: Actor) => {
  await w.s.apply(saveChosenPuzzleFile, actor);
});
When('the team follows adding puzzles in another environment', async (w) => {
  await w.s.apply(followOtherPuzzleEnvironment);
});

Given(
  '{actor} has stopped saving the chosen puzzle file',
  async (w, actor: Actor) => {
    await w.s.apply(prepareSavingPuzzleFile, actor);
    await w.s.apply(askToStopPuzzleLoading, actor);
    await w.s.apply(confirmStoppingPuzzleLoading, actor);
    await w.s.apply(controlPuzzleFileSave, null, actor);
    await w.s.apply(cancelStoppingPuzzleLoading, actor);
  }
);
