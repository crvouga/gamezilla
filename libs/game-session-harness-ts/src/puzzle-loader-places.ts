import { catalogueGamePath } from '@libs/game-puzzle-client-ts/puzzle-catalogue-client';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { PUZZLE_CATALOGUE_PATH } from '@libs/observatory-shared-ts/observatory-routes';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { puzzleFileGameOf } from './puzzle-file-game';

export type LoaderPlace = 'load' | 'source';

export async function openPuzzleLoader(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const person = s.actors.get(actor);
  if (!person) throw new Error('Actor missing');
  await person.openLink(
    catalogueGamePath(PUZZLE_CATALOGUE_PATH, puzzleFileGameOf(s).id)
  );
}

export type LoaderRunner = Pick<OpenHarness, 'apply' | 'read'>;

export async function readLoaderPosition(
  s: ProductHarness,
  actor: string
): Promise<{ stage: string; place: string } | null> {
  const ui = await actorUi(s, actor);
  const content = ui.get('puzzle-load-content');
  if (!(await content.isVisible())) return null;
  return {
    stage: (await content.attribute('data-stage')) ?? '',
    place: (await content.attribute('data-place')) ?? '',
  };
}

async function loaderDialogOpen(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  return (
    (await ui.get('puzzle-load-stop-modal').isVisible()) ||
    (await ui.get('pending-navigation-warning').isVisible())
  );
}

export async function showLoaderPlace(
  s: ProductHarness,
  actor: string,
  wanted: LoaderPlace
): Promise<boolean> {
  const at = await readLoaderPosition(s, actor);
  if (at === null) return false;
  if (at.place === wanted) return true;
  const ui = await actorUi(s, actor);
  if (await loaderDialogOpen(s, actor)) {
    if (!(await ui.get('puzzle-load-stop-success').isVisible())) return false;
    await ui.key('escape');
    if (await loaderDialogOpen(s, actor)) return false;
  }
  if (wanted === 'source') {
    const row = ui.get('puzzle-load-source');
    if (!(await row.isVisible())) return false;
    await row.tap();
  } else {
    if (at.place !== 'source' || at.stage === 'saving') return false;
    await ui.get(Handles.navBack).tap();
  }
  return (await readLoaderPosition(s, actor))?.place === wanted;
}

export const openLoaderPlace = scenarioAction({
  name: 'openLoaderPlace',
  act: async (s, actor: string, place: LoaderPlace) => {
    await showLoaderPlace(s, actor, place);
  },
});
