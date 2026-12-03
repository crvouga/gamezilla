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

function puzzleFileGame(
  game: ReturnType<typeof harnessGameOf>
): PuzzleFileGame | null {
  const source = game.shared.registration.capabilities.puzzles?.source;
  if (!isTurnHarnessGame(game) || source === undefined) return null;
  if (game.puzzleFile === undefined)
    throw new Error(`${game.label} names no lines of its puzzle file`);
  return { id: game.shared.id, source, file: game.puzzleFile };
}

export function usePuzzleFileGame(
  s: ProductHarness,
  game: PuzzleFileGame
): void {
  chosen.set(s, game);
}

export function usePuzzleFileGameOf(s: ProductHarness, id: string): void {
  const game = puzzleFileGame(harnessGameOf(s, id));
  if (game === null) throw new Error(`${id} offers no puzzle file`);
  usePuzzleFileGame(s, game);
}

export const addPuzzlesOfGame = scenarioAction({
  name: 'addPuzzlesOfGame',
  act: (s, id: string) => {
    usePuzzleFileGameOf(s, id);
  },
});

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
