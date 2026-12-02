import { catalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { deviceMemberIdOf } from '@libs/harness-ts/identity';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { twoPartPuzzleFile } from './puzzle-file-fixtures';
import { puzzleFileGameOf } from './puzzle-file-game';
import { openPuzzleLoader, showLoaderPlace } from './puzzle-loader-places';
import { surveyPuzzleSource } from './puzzle-source-ui';

const SOURCE_CHECK_PATH = '/api/query';
const SOURCE_SAVE_METHOD = 'PUT';
const SOURCE_SAVE_PATH = '/api/blobs/*';

export const leavePuzzleLoading = scenarioAction({
  name: 'leavePuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    await actorUi(s, actor);
    await s.actors.get(actor)?.openLink('/');
    await s.session.waitForIdle();
  },
});

export const controlPuzzleFileCheck = scenarioAction({
  name: 'controlPuzzleFileCheck',
  act: async (s, outcome: 'hold' | 'fail' | null, actor: string = 'alice') => {
    s.harness.loadBalancer.requests.set(
      actor,
      'POST',
      SOURCE_CHECK_PATH,
      outcome
    );
  },
});

export const forgetPuzzleFileChecks = scenarioAction({
  name: 'forgetPuzzleFileChecks',
  act: async (s, actor: string = 'alice') => {
    const client = await s.harness.spawnClient(actor);
    const identity = await deviceMemberIdOf(s, actor);
    if (identity === null) return;
    const engine = client.syncEnginePool.peekReady(
      client.env.resolveDatabaseName({ userId: identity })
    );
    if (engine === null) return;
    await engine.db.run(
      sql`DELETE FROM sync_engine_query_snapshots WHERE query_name = ${catalogueSource.name}`
    );
  },
});

export const reopenPuzzleFile = scenarioAction({
  name: 'reopenPuzzleFile',
  act: async (s, actor: string = 'alice') => {
    await Promise.resolve(leavePuzzleLoading.act(s, actor));
    await openPuzzleLoader(s, actor);
    await s.session.waitForIdle();
  },
});

export const reopenPuzzleFileWithCheck = scenarioAction({
  name: 'reopenPuzzleFileWithCheck',
  act: async (s, outcome: 'hold' | 'fail' | null, actor: string = 'alice') => {
    await Promise.resolve(leavePuzzleLoading.act(s, actor));
    s.harness.loadBalancer.requests.set(
      actor,
      'POST',
      SOURCE_CHECK_PATH,
      outcome
    );
    await openPuzzleLoader(s, actor);
    await s.session.waitForIdle();
  },
});

export const checkPuzzleFileAgain = scenarioAction({
  name: 'checkPuzzleFileAgain',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await showLoaderPlace(s, actor, 'source');
    if (await ui.get('puzzle-source-recheck').isVisible())
      await ui.get('puzzle-source-recheck').tap();
    else await Promise.resolve(reopenPuzzleFile.act(s, actor));
    await s.session.waitForIdle();
  },
});

export const choosePuzzleFile = scenarioAction({
  name: 'choosePuzzleFile',
  act: async (s, invalid: boolean = false, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    const { file } = puzzleFileGameOf(s);
    await showLoaderPlace(s, actor, 'source');
    await ui.get('puzzle-load-file').selectFile({
      name: `${actor}-puzzles.csv`,
      bytes: [
        ...new TextEncoder().encode(
          invalid ? file.notAPuzzleFile : twoPartPuzzleFile(file, 2)
        ),
      ],
    });
  },
});

export const saveChosenPuzzleFile = scenarioAction({
  name: 'saveChosenPuzzleFile',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await showLoaderPlace(s, actor, 'source');
    if (await ui.get('puzzle-source-save').isVisible())
      await ui.get('puzzle-source-save').tap();
    await s.session.waitForIdle();
  },
});

export const controlPuzzleFileSave = scenarioAction({
  name: 'controlPuzzleFileSave',
  act: async (s, outcome: 'hold' | 'fail' | null, actor: string = 'alice') => {
    s.harness.loadBalancer.requests.set(
      actor,
      SOURCE_SAVE_METHOD,
      SOURCE_SAVE_PATH,
      outcome
    );
  },
});

export const awaitPuzzleFileSaveSettled = scenarioAction({
  name: 'awaitPuzzleFileSaveSettled',
  act: async (s, actor: string = 'alice') => {
    await pollUntil(
      s,
      async () => ((await surveyPuzzleSource(s, actor)).saving ? null : true),
      { maxMs: 15000, description: 'puzzle file save settled' }
    );
  },
});

export const finishSavingChosenPuzzleFile = scenarioAction({
  name: 'finishSavingChosenPuzzleFile',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await showLoaderPlace(s, actor, 'source');
    if (!(await ui.get('puzzle-source-save').isVisible())) return;
    if ((await surveyPuzzleSource(s, actor)).offline) return;
    await Promise.resolve(saveChosenPuzzleFile.act(s, actor));
    await pollUntil(
      s,
      async () => {
        const source = await surveyPuzzleSource(s, actor);
        return source.saved || source.saveFailed ? true : null;
      },
      { maxMs: 15000, description: 'chosen puzzle file save outcome' }
    );
  },
});

export async function readStopPuzzleChoice(
  s: ProductHarness,
  actor: string = 'alice'
) {
  const ui = await actorUi(s, actor);
  const visible = await ui.get('puzzle-load-stop-modal').isVisible();
  const text = visible
    ? ((await ui.get('puzzle-load-stop-modal').text()) ?? '')
    : '';
  const submit = ui.get('puzzle-load-stop-confirm');
  return {
    visible,
    confirming:
      (await submit.isVisible()) && !text.includes('Something went wrong'),
    confirmEnabled:
      (await submit.isVisible()) &&
      (await submit.attribute('disabled')) === null,
    stopping: visible && text.includes('Working'),
    failed: visible && text.includes('Something went wrong'),
    succeeded: await ui.get('puzzle-load-stop-success').isVisible(),
    text,
  };
}

export const askToStopPuzzleLoading = scenarioAction({
  name: 'askToStopPuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    if (!(await ui.get('puzzle-load-stop').isVisible()))
      await showLoaderPlace(s, actor, 'load');
    if (await ui.get('puzzle-load-stop').isVisible())
      await ui.get('puzzle-load-stop').tap();
  },
});

export const cancelStoppingPuzzleLoading = scenarioAction({
  name: 'cancelStoppingPuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    await ui.key('escape');
  },
});

export const confirmStoppingPuzzleLoading = scenarioAction({
  name: 'confirmStoppingPuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    const ui = await actorUi(s, actor);
    if (await ui.get('puzzle-load-stop-confirm').isVisible())
      await ui.get('puzzle-load-stop-confirm').tap();
    await s.session.waitForIdle();
  },
});

export const awaitStoppingPuzzleLoading = scenarioAction({
  name: 'awaitStoppingPuzzleLoading',
  act: async (s, actor: string = 'alice') => {
    await pollUntil(
      s,
      async () =>
        (await readStopPuzzleChoice(s, actor)).stopping ? true : null,
      { maxMs: 15000, description: 'unfinished stop shown as stopping' }
    );
  },
});

export const controlStoppingPuzzleLoading = scenarioAction({
  name: 'controlStoppingPuzzleLoading',
  act: async (s, outcome: 'hold' | 'fail' | null, actor: string = 'alice') => {
    s.harness.loadBalancer.requests.set(
      actor,
      'POST',
      '/api/mutations',
      outcome
    );
  },
});
