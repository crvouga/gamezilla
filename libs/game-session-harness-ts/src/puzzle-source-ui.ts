import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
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

export const SAVED_PUZZLE_FILE_NAME = 'team-puzzles.csv';

const reuseOnly = new WeakSet<ProductHarness>();
export function onlyUseSavedPuzzleSource(s: ProductHarness) {
  return reuseOnly.has(s);
}

export async function readPuzzleSource(s: ProductHarness, actor = 'alice') {
  const ui = await actorUi(s, actor);
  const shown = (name: string) => ui.get(name).isVisible();
  const enabled = async (name: string) => {
    if (!(await shown(name))) return false;
    try {
      return (await ui.get(name).attribute('disabled')) === null;
    } catch (error) {
      if (error instanceof ElementNotFoundError) return false;
      throw error;
    }
  };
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
    startOffered: await enabled('puzzle-load-start'),
    offline: await shown('puzzle-load-offline'),
    offlineMessage: (await shown('puzzle-load-offline'))
      ? await ui.get('puzzle-load-offline').text()
      : null,
  };
}

export async function surveyPuzzleSource(s: ProductHarness, actor = 'alice') {
  await showLoaderPlace(s, actor, 'source');
  const source = await readPuzzleSource(s, actor);
  await showLoaderPlace(s, actor, 'load');
  const hub = await readPuzzleSource(s, actor);
  return { ...source, startOffered: hub.startOffered };
}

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
