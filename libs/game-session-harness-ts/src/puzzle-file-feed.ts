import { pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  finishCatalogueLoad,
  joinPuzzleTeam,
  seedSavedCatalogueFile,
} from './catalogue-load';
import { harnessGameOf } from './harness-game-of';
import { mixedPuzzleFile, readId } from './puzzle-file-fixtures';
import { puzzleFileGameOf, usePuzzleFileGameOf } from './puzzle-file-game';
import { followPuzzleImport, startPuzzleLoading } from './puzzle-import-ui';
import { puzzleNamespaceOfGame } from './puzzle-pool';
import { readPuzzleOnBoard } from './puzzle-probe';
import { readCataloguePuzzles, retireCataloguePuzzle } from './puzzle-records';
import { moveOnToNextPuzzle, skipGamePuzzle } from './puzzle-screen';
import { SAVED_PUZZLE_FILE_NAME } from './puzzle-source-ui';

const added = new WeakMap<ProductHarness, readonly string[]>();
const passes = new WeakMap<ProductHarness, Map<string, readonly string[]>>();

const ADDER = 'puzzle-adder';

export const addPuzzlesInPlaceOfPool = scenarioAction({
  name: 'addPuzzlesInPlaceOfPool',
  act: async (s, gameId: string, good: number, broken: number) => {
    usePuzzleFileGameOf(s, gameId);
    const { source, file } = puzzleFileGameOf(s);
    const namespace = puzzleNamespaceOfGame(harnessGameOf(s, gameId));
    for (const id of await readCataloguePuzzles(s, namespace))
      await Promise.resolve(retireCataloguePuzzle.act(s, id));
    const mixed = mixedPuzzleFile(file, good, broken);
    await seedSavedCatalogueFile(s, source, {
      id: 'mixed-puzzles',
      filename: SAVED_PUZZLE_FILE_NAME,
      text: mixed.text,
    });
    await Promise.resolve(signInWithGoogle.act(s, ADDER));
    await Promise.resolve(joinPuzzleTeam.act(s, ADDER));
    await Promise.resolve(followPuzzleImport.act(s, ADDER));
    await Promise.resolve(startPuzzleLoading.act(s, ADDER));
    await Promise.resolve(finishCatalogueLoad.act(s));
    const columns = file.header.split(',');
    added.set(
      s,
      mixed.good.map((line) => {
        const id = readId(source, columns, line);
        if (id === null) throw new Error(`${line} is not a good puzzle`);
        return id;
      })
    );
    await pollUntil(
      s,
      async () =>
        (await readCataloguePuzzles(s, namespace)).length === good
          ? true
          : null,
      { maxMs: 15000, description: 'the added puzzles in the pool' }
    );
  },
});

export function readAddedGoodPuzzles(s: ProductHarness): readonly string[] {
  return added.get(s) ?? [];
}

const MAX_FEED_PASSES = 1000;

async function skipOneFeedPuzzle(
  s: ProductHarness,
  actor: string,
  served: string[]
): Promise<boolean> {
  const id = await readPuzzleOnBoard(s, actor);
  if (id === null || served.includes(id)) return false;
  served.push(id);
  await Promise.resolve(skipGamePuzzle.act(s, actor));
  await Promise.resolve(moveOnToNextPuzzle.act(s, actor));
  return true;
}

function recordFeedPass(
  s: ProductHarness,
  actor: string,
  served: readonly string[]
): void {
  const actors = passes.get(s) ?? new Map<string, readonly string[]>();
  actors.set(actor, served);
  passes.set(s, actors);
}

export const passThroughPuzzleFeed = scenarioAction({
  name: 'passThroughPuzzleFeed',
  act: async (s, actor: string) => {
    const served: string[] = [];
    for (let pass = 0; pass < MAX_FEED_PASSES; pass++) {
      if (!(await skipOneFeedPuzzle(s, actor, served))) {
        recordFeedPass(s, actor, served);
        return;
      }
    }
    throw new Error(`the puzzle feed for ${actor} never ends`);
  },
});

export function readPuzzleFeedPass(
  s: ProductHarness,
  actor: string
): readonly string[] {
  return passes.get(s)?.get(actor) ?? [];
}
