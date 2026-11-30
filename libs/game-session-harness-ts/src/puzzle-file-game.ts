/**
 * The game whose puzzles a run adds from a file: its id (its loader's
 * page), its puzzle file and its author's lines of that file. A run names
 * it when it first follows adding puzzles; until then the world's only
 * game offering a puzzle file is meant.
 */

import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { isTurnHarnessGame } from './harness-game';
import { harnessGameOf, registeredHarnessGames } from './harness-game-of';
import type { PuzzleFileFixtures } from './puzzle-file-fixtures';

export type PuzzleFileGame = {
  readonly id: string;
  readonly source: PuzzleCatalogueSource;
  readonly file: PuzzleFileFixtures;
};

const chosen = new WeakMap<ProductHarness, PuzzleFileGame>();

/** `game`'s puzzle file, or `null` for a game offering none. */
function puzzleFileGame(
  game: ReturnType<typeof harnessGameOf>
): PuzzleFileGame | null {
  const source = game.shared.registration.capabilities.puzzles?.source;
  if (!isTurnHarnessGame(game) || source === undefined) return null;
  if (game.puzzleFile === undefined)
    throw new Error(`${game.label} names no lines of its puzzle file`);
  return { id: game.shared.id, source, file: game.puzzleFile };
}

/** The run `s` adds the puzzles of `game` from here on. */
export function usePuzzleFileGame(
  s: ProductHarness,
  game: PuzzleFileGame
): void {
  chosen.set(s, game);
}

/** The run `s` adds the puzzles of the game `id`, as its world registers it. */
export function usePuzzleFileGameOf(s: ProductHarness, id: string): void {
  const game = puzzleFileGame(harnessGameOf(s, id));
  if (game === null) throw new Error(`${id} offers no puzzle file`);
  usePuzzleFileGame(s, game);
}

/** From here on the run adds the puzzles of the game `id`. */
export const addPuzzlesOfGame = scenarioAction({
  name: 'addPuzzlesOfGame',
  act: (s, id: string) => {
    usePuzzleFileGameOf(s, id);
  },
});

/** The game whose puzzles `s` adds: the one it named, or the world's only one. */
export function puzzleFileGameOf(s: ProductHarness): PuzzleFileGame {
  const named = chosen.get(s);
  if (named !== undefined) return named;
  const offering = registeredHarnessGames(s).flatMap((game) => {
    const offered = puzzleFileGame(game);
    return offered === null ? [] : [offered];
  });
  const [only] = offering;
  if (only === undefined || offering.length > 1)
    throw new Error(
      'name the game whose puzzles this run adds (followPuzzleImport with its id)'
    );
  return only;
}
