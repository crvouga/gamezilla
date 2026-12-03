import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type { PuzzleFixture } from '@libs/game-session-harness-ts/known-puzzles';
import { chosenFeedTheme } from '@libs/game-session-harness-ts/puzzle-feed-choices';
import { theKnownPuzzle } from '@libs/game-session-harness-ts/puzzle-moves';
import type { PoolPuzzle } from '@libs/game-session-harness-ts/puzzle-pool';
import { themesWith } from './puzzle-world';

export type ThemePool = {
  readonly theme: string;
  readonly pool: readonly PoolPuzzle[];
  readonly themed: readonly string[];
};

export function themePool(game: TurnHarnessGame): ThemePool {
  const theme = chosenFeedTheme(game);
  const known = theKnownPuzzle(game);
  const others = (game.fixtures.puzzles ?? []).filter(
    (fixture) => fixture.record.id !== known.record.id
  );
  const [second, third] = others;
  const [without] = game.fixtures.morePuzzles ?? [];
  if (second === undefined || third === undefined || without === undefined)
    throw new Error(
      `${game.label}: a pool with and without the theme needs three known puzzles and one more puzzle`
    );
  const entries: readonly (readonly [PuzzleFixture, boolean])[] = [
    [known, true],
    [second, true],
    [third, true],
    [without, false],
  ];
  return {
    theme,
    pool: entries.map(([fixture, themed]) => ({
      id: fixture.record.id,
      themes: themesWith(fixture.record.themes, theme, themed),
    })),
    themed: entries
      .filter(([, themed]) => themed)
      .map(([fixture]) => fixture.record.id),
  };
}
