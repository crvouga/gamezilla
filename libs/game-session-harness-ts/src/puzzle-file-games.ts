/**
 * The choice of game to add puzzles to, under Administration: one row per
 * game offering a puzzle file, each opening that game's loader; a person
 * outside the team sees only why they may not.
 *
 * A scenario can move to an environment where no game offers a puzzle
 * file: another world registering only the games of its own that offer
 * none, with the same people on the team. Looking for a game, and what the
 * choice shows, then happen there.
 */

import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { type OpenHarness, openHarness } from '@libs/harness-ts/open-harness';
import { PUZZLE_CATALOGUE_PATH } from '@libs/observatory-shared-ts/observatory-routes';
import { joinPuzzleTeam, puzzleTeamOf } from './catalogue-load';
import { gameSystem } from './game-system';
import type { HarnessGame } from './harness-game';
import { registeredHarnessGames } from './harness-game-of';
import { usePuzzleFileGameOf } from './puzzle-file-game';

const elsewhere = new WeakMap<ProductHarness, OpenHarness>();

function offersPuzzleFile(game: HarnessGame): boolean {
  return game.shared.registration.capabilities.puzzles?.source !== undefined;
}

/** The games of the world `s` runs that offer no puzzle file, by id. */
export function gamesWithoutPuzzleFile(s: ProductHarness): readonly string[] {
  return registeredHarnessGames(s)
    .filter((game) => !offersPuzzleFile(game))
    .map((game) => game.shared.id);
}

/**
 * The scenario carries on in an environment where no game offers a puzzle
 * file, the people on the team in `s` on its team too. It closes with `s`.
 */
export const moveToEnvironmentWithoutPuzzleFiles = scenarioAction({
  name: 'moveToEnvironmentWithoutPuzzleFiles',
  act: async (s) => {
    const games = registeredHarnessGames(s).filter(
      (game) => !offersPuzzleFile(game)
    );
    if (games.length === 0)
      throw new Error('every game of this world offers a puzzle file');
    const run = await openHarness(gameSystem('without-puzzle-files', games));
    s.session.onDispose(() => run[Symbol.asyncDispose]());
    for (const actor of puzzleTeamOf(s)) {
      await run.apply(signInWithGoogle, actor);
      await run.apply(joinPuzzleTeam, actor);
    }
    elsewhere.set(s, run);
  },
});

/** Open the choice of game to add puzzles to, as its link does. */
export const lookForPuzzleFileGames = scenarioAction({
  name: 'lookForPuzzleFileGames',
  act: async (s, actor: string) => {
    const other = elsewhere.get(s);
    if (other !== undefined) {
      await other.apply(lookForPuzzleFileGames, actor);
      return;
    }
    await actorUi(s, actor);
    const person = s.actors.get(actor);
    if (!person) throw new Error('Actor missing');
    await person.openLink(PUZZLE_CATALOGUE_PATH);
    await s.session.waitForIdle();
    await pollUntil(
      s,
      async () => {
        const choice = await readPuzzleFileGames(s, actor);
        return choice.denied || choice.noneOffered || choice.offered.length > 0
          ? true
          : null;
      },
      { maxMs: 15000, description: 'the choice of game to add puzzles to' }
    );
  },
});

/** Choose the game `gameId` on the choice of game; the run adds its puzzles. */
export const choosePuzzleFileGame = scenarioAction({
  name: 'choosePuzzleFileGame',
  act: async (s, actor: string, gameId: string) => {
    usePuzzleFileGameOf(s, gameId);
    await Promise.resolve(lookForPuzzleFileGames.act(s, actor));
    const ui = await actorUi(s, actor);
    await ui.get(`catalogue-game-${gameId}`).tap();
    await s.session.waitForIdle();
    await ui.get('puzzle-load-content').expect.visible();
  },
});

/**
 * What the choice of game shows `actor`, in the environment the scenario is
 * in: the games of that world offered (by id), the word that no game is,
 * or why `actor` may not choose one.
 */
export async function readPuzzleFileGames(
  s: ProductHarness,
  actor: string
): Promise<{
  readonly offered: readonly string[];
  readonly noneOffered: boolean;
  readonly denied: boolean;
}> {
  const other = elsewhere.get(s);
  if (other !== undefined) return other.read(readPuzzleFileGames, actor);
  const ui = await actorUi(s, actor);
  const offered: string[] = [];
  for (const game of registeredHarnessGames(s))
    if (await ui.get(`catalogue-game-${game.shared.id}`).isVisible())
      offered.push(game.shared.id);
  return {
    offered,
    noneOffered: await ui.get('catalogue-games-empty').isVisible(),
    denied: await ui.get('permission-denial').isVisible(),
  };
}
