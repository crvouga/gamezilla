import { scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { defineProductSystem } from '@libs/harness-ts/define-product-system';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { type OpenHarness, openHarness } from '@libs/harness-ts/open-harness';
import { joinPuzzleTeam, readCataloguePool } from './catalogue-load';
import { addPuzzlesOfGame, puzzleFileGameOf } from './puzzle-file-game';
import { followPuzzleImport } from './puzzle-import-ui';
import {
  inspectPuzzleSource,
  reusePuzzleFile,
  savePuzzleFile,
} from './puzzle-source-ui';

const environments = new WeakMap<
  ProductHarness,
  {
    run: OpenHarness;
    before: number;
    ready: boolean;
    /** What the other environment's loader said when it was last refreshed. */
    source?: Awaited<ReturnType<typeof inspectPuzzleSource>>;
  }
>();
export const prepareOtherPuzzleEnvironment = scenarioAction({
  name: 'prepareOtherPuzzleEnvironment',
  act: async (s) => {
    if (environments.has(s)) return;
    const run = await openHarness(
      defineProductSystem(s.harness.composition, {
        sharedDataStore: s.harness.server.blob.withPrefix('shared/'),
      })
    );
    s.session.onDispose(() => run[Symbol.asyncDispose]());
    await run.apply(addPuzzlesOfGame, puzzleFileGameOf(s).id);
    environments.set(s, {
      run,
      before: await run.read(readCataloguePool),
      ready: false,
    });
  },
});

export const followOtherPuzzleEnvironment = scenarioAction({
  name: 'followOtherPuzzleEnvironment',
  act: async (s) => {
    await Promise.resolve(prepareOtherPuzzleEnvironment.act(s));
    const other = environments.get(s);
    if (!other) throw new Error('Other environment missing');
    if (!other.ready) {
      await other.run.apply(signInWithGoogle, 'alice');
      await other.run.apply(joinPuzzleTeam, 'alice');
      other.ready = true;
    }
    await other.run.apply(followPuzzleImport, 'alice');
  },
});

/** What the other environment's loader said at its last refresh. */
export async function readOtherPuzzleSource(s: ProductHarness) {
  const source = environments.get(s)?.source;
  if (!source)
    throw new Error('Refresh the other environment before reading it');
  return source;
}

export const refreshOtherPuzzleSource = scenarioAction({
  name: 'refreshOtherPuzzleSource',
  act: async (s) => {
    const other = environments.get(s);
    if (!other) throw new Error('Other environment missing');
    await other.run.apply(reusePuzzleFile);
    other.source = await inspectPuzzleSource(other.run, 'alice');
  },
});

export const saveFirstPuzzleFileElsewhere = scenarioAction({
  name: 'saveFirstPuzzleFileElsewhere',
  act: async (s) => {
    await Promise.resolve(followOtherPuzzleEnvironment.act(s));
    const other = environments.get(s);
    if (!other) throw new Error('Other environment missing');
    await other.run.apply(savePuzzleFile, 'alice');
  },
});

export const savePuzzleFileInAnotherEnvironment = scenarioAction({
  name: 'savePuzzleFileInAnotherEnvironment',
  act: async (s) => {
    await Promise.resolve(prepareOtherPuzzleEnvironment.act(s));
    const other = environments.get(s);
    if (!other) throw new Error('Other environment missing');
    await other.run.apply(signInWithGoogle, 'alice');
    await other.run.apply(joinPuzzleTeam, 'alice');
    await other.run.apply(followPuzzleImport, 'alice');
    await other.run.apply(savePuzzleFile, 'alice');
    await Promise.resolve(reusePuzzleFile.act(s));
  },
});
export async function otherPuzzleEnvironmentUnchanged(
  s: ProductHarness
): Promise<boolean> {
  const other = environments.get(s);
  if (!other) throw new Error('Other environment not prepared');
  return (await other.run.read(readCataloguePool)) === other.before;
}
