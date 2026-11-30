/**
 * Puzzles the team added from the game's puzzle file, as a solver meets
 * them: the team adds a file of good and broken puzzles in place of the
 * game's pool, and a solver passes through every puzzle the feed offers.
 */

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
import { readCataloguePuzzles, retireCataloguePuzzle } from './puzzle-records';
import {
  moveOnToNextPuzzle,
  readPuzzleOnBoard,
  skipGamePuzzle,
} from './puzzle-screen';
import { SAVED_PUZZLE_FILE_NAME } from './puzzle-source-ui';

const added = new WeakMap<ProductHarness, readonly string[]>();
const passes = new WeakMap<ProductHarness, Map<string, readonly string[]>>();

/** Who on the team adds the file, beside the scenario's people. */
const ADDER = 'puzzle-adder';

/**
 * The game `gameId`'s pool is put away, and the team adds `good` good
 * puzzles and `broken` broken ones from its puzzle file in its place.
 */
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

/** The good puzzles the team added in place of the pool, by id. */
export function readAddedGoodPuzzles(s: ProductHarness): readonly string[] {
  return added.get(s) ?? [];
}

/**
 * `actor`, on a puzzle of the feed, skips it and moves on until the feed
 * comes round to a puzzle already met, or offers none.
 */
export const passThroughPuzzleFeed = scenarioAction({
  name: 'passThroughPuzzleFeed',
  act: async (s, actor: string) => {
    const served: string[] = [];
    for (;;) {
      const id = await readPuzzleOnBoard(s, actor);
      if (id === null || served.includes(id)) break;
      served.push(id);
      await Promise.resolve(skipGamePuzzle.act(s, actor));
      await Promise.resolve(moveOnToNextPuzzle.act(s, actor));
    }
    const actors = passes.get(s) ?? new Map<string, readonly string[]>();
    actors.set(actor, served);
    passes.set(s, actors);
  },
});

/** The puzzles `actor`'s last pass through the feed met, in order. */
export function readPuzzleFeedPass(
  s: ProductHarness,
  actor: string
): readonly string[] {
  return passes.get(s)?.get(actor) ?? [];
}
