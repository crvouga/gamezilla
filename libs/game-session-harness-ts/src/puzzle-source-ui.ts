import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  forgetSavedCatalogueFile,
  seedSavedCatalogueFile,
} from './catalogue-load';
import { brokenUpdatesFile, twoPartPuzzleFile } from './puzzle-file-fixtures';
import { puzzleFileGameOf } from './puzzle-file-game';
import {
  type LoaderRunner,
  openLoaderPlace,
  openPuzzleLoader,
  showLoaderPlace,
} from './puzzle-loader-places';

/** What the team's saved puzzle file is called, wherever the harness saves it. */
export const SAVED_PUZZLE_FILE_NAME = 'team-puzzles.csv';

const reuseOnly = new WeakSet<ProductHarness>();
export function onlyUseSavedPuzzleSource(s: ProductHarness) {
  return reuseOnly.has(s);
}

/**
 * What the place shown says about the puzzle file. The file's controls are
 * on the `source` place and adding puzzles is the hub's command: a control
 * of the place not shown reads as not shown, which is what the person
 * sees. It never navigates; `inspectPuzzleSource` reads both places.
 */
export async function readPuzzleSource(s: ProductHarness, actor = 'alice') {
  const ui = await actorUi(s, actor);
  const shown = (name: string) => ui.get(name).isVisible();
  const enabled = async (name: string) =>
    (await shown(name)) && (await ui.get(name).attribute('disabled')) === null;
  const saved = await shown('puzzle-source-saved');
  return {
    saved,
    chosen: await shown('puzzle-source-chosen'),
    filename: saved ? await ui.get('puzzle-source-saved').text() : null,
    checking: await shown('puzzle-source-checking'),
    checkOffline: await shown('puzzle-source-check-offline'),
    checkFailed: await shown('puzzle-source-error'),
    checkAgainOffered: await shown('puzzle-source-recheck'),
    checkAgainEnabled: await enabled('puzzle-source-recheck'),
    saving: await shown('puzzle-source-saving'),
    progressVisible: await shown('puzzle-source-progress'),
    saveFailed: await shown('puzzle-source-save-error'),
    saveError: (await shown('puzzle-source-save-error'))
      ? await ui.get('puzzle-source-save-error').text()
      : null,
    saveEnabled: await enabled('puzzle-source-save'),
    chooseEnabled:
      (await shown('puzzle-load-file')) &&
      (await ui.get('puzzle-load-file').attribute('aria-disabled')) !== 'true',
    needsFile: await shown('puzzle-source-missing'),
    saveOffered: await shown('puzzle-source-save'),
    // The hub offers adding puzzles only from a saved file.
    startOffered: await enabled('puzzle-load-start'),
    offline: await shown('puzzle-load-offline'),
    offlineMessage: (await shown('puzzle-load-offline'))
      ? await ui.get('puzzle-load-offline').text()
      : null,
  };
}

/**
 * Both places of the loader, as an action looks them over: the puzzle
 * file's own place first, then the hub, where it ends. A place a dialog
 * covers or the stage does not show cannot be opened; its controls read as
 * not shown.
 */
export async function surveyPuzzleSource(s: ProductHarness, actor = 'alice') {
  await showLoaderPlace(s, actor, 'source');
  const source = await readPuzzleSource(s, actor);
  await showLoaderPlace(s, actor, 'load');
  const hub = await readPuzzleSource(s, actor);
  return { ...source, startOffered: hub.startOffered };
}

/**
 * The same look over both places for a step or a model binding: it opens
 * each place with an action and reads it, so no read navigates.
 */
export async function inspectPuzzleSource(run: LoaderRunner, actor = 'alice') {
  await run.apply(openLoaderPlace, actor, 'source');
  const source = await run.read(readPuzzleSource, actor);
  await run.apply(openLoaderPlace, actor, 'load');
  const hub = await run.read(readPuzzleSource, actor);
  return { ...source, startOffered: hub.startOffered };
}

export async function reloadPuzzleSource(s: ProductHarness, actor = 'alice') {
  const person = s.actors.get(actor);
  if (!person) throw new Error('Actor missing');
  await person.openLink('/more');
  await openPuzzleLoader(s, actor);
  await pollUntil(
    s,
    async () => {
      const source = await surveyPuzzleSource(s, actor);
      return source.saved || source.needsFile || source.offline ? true : null;
    },
    { maxMs: 15000, description: 'shared puzzle file availability' }
  );
}

export const savePuzzleFile = scenarioAction({
  name: 'savePuzzleFile',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    const view = await pollUntil(
      s,
      async () => {
        const source = await surveyPuzzleSource(s, actor);
        return source.saved || source.offline || source.saveOffered
          ? source
          : null;
      },
      { maxMs: 15000, description: 'puzzle file availability before saving' }
    );
    if (view.saved || view.offline) return;
    await showLoaderPlace(s, actor, 'source');
    await ui.get('puzzle-load-file').selectFile({
      name: SAVED_PUZZLE_FILE_NAME,
      bytes: [
        ...new TextEncoder().encode(
          twoPartPuzzleFile(puzzleFileGameOf(s).file, 1)
        ),
      ],
    });
    await ui.get('puzzle-source-save').tap();
    await pollUntil(
      s,
      async () => ((await surveyPuzzleSource(s, actor)).saved ? true : null),
      { maxMs: 15000, description: 'puzzle file saved' }
    );
  },
});

export const noSavedPuzzleFile = scenarioAction({
  name: 'noSavedPuzzleFile',
  act: async (s) => {
    reuseOnly.add(s);
    await forgetSavedCatalogueFile(s, puzzleFileGameOf(s).source);
    await reloadPuzzleSource(s);
  },
});

export const reusePuzzleFile = scenarioAction({
  name: 'reusePuzzleFile',
  act: async (s) => {
    reuseOnly.add(s);
    await reloadPuzzleSource(s);
  },
});

/** Fixture input, not a second implementation of publishing or importing. */
export const seedSavedPuzzleFile = scenarioAction({
  name: 'seedSavedPuzzleFile',
  act: async (s, broken: boolean = false) => {
    reuseOnly.add(s);
    const { source, file } = puzzleFileGameOf(s);
    await seedSavedCatalogueFile(s, source, {
      id: broken ? 'saved-broken-puzzles' : 'saved-puzzles',
      filename: SAVED_PUZZLE_FILE_NAME,
      text: broken ? brokenUpdatesFile(file, 1) : twoPartPuzzleFile(file, 1),
    });
    await reloadPuzzleSource(s);
  },
});
