/**
 * The games every shared suite and shared specification runs for: every
 * registered game, as production registers it, and the test-only reference
 * game beside them. Each is held to exactly what it offers.
 */

import { join, relative } from 'node:path';
import {
  gameSystem,
  openGameHarness,
} from '@libs/game-session-harness-ts/game-system';
import type {
  HarnessGame,
  TurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  requiredGames,
  SHARED_SPECIFICATION_KINDS,
  specificationGames,
} from '@libs/games-harness-ts/game-conformance';
import { HARNESS_GAMES } from '@libs/games-harness-ts/harness-games';
import {
  isLiveBrowserMode,
  type OpenHarnessOptions,
  resolveHarnessMode,
} from '@libs/harness-ts/mode';
import type { OpenHarness } from '@libs/harness-ts/open-harness';
import { packageSpecs } from '@libs/harness-ts/spec-sources';
import { recordVariantRequirements } from '@pkgs/conformance-server-ts/evidence-store';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { SOLO_COUNT_GAME } from './probes/solo-count-game';
import { COUNTING_RACE_GAME } from './reference-game/counting-race-game';
import { SECRET_PICK_GAME } from './reference-game/secret-pick-game';

/**
 * A live browser loads the app as it ships, which registers the production
 * games only: the test-only reference games exist in the in-process world
 * alone, so a browser run holds the shared specifications to the games it
 * can open.
 */
export const CONFORMANCE_GAMES: readonly HarnessGame[] = isLiveBrowserMode(
  resolveHarnessMode()
)
  ? HARNESS_GAMES
  : [...HARNESS_GAMES, COUNTING_RACE_GAME, SOLO_COUNT_GAME, SECRET_PICK_GAME];

/**
 * The games a shared specification (`specs/games/<file>`, any kind) holds
 * for: every conformance game offering what it shows.
 */
export function gamesHeldTo(specUri: string): readonly HarnessGame[] {
  return specificationGames(specUri, CONFORMANCE_GAMES);
}

/** A turn-specific binding must refuse an incorrect plan rather than drop a game's obligation. */
export function turnGamesHeldTo(specUri: string): readonly TurnHarnessGame[] {
  return gamesHeldTo(specUri).map((game) => {
    if (!isTurnHarnessGame(game))
      throw new Error(`${specUri}: ${game.label} has no turn capability`);
    return game;
  });
}

const ROOT = join(import.meta.dir, '../../..');

/**
 * Every spec of `specs/games/` a game is held to: the specs this package's
 * spec run executes, so a `# live` objective, measured only against a
 * deployment, binds no game (the glossary and events do not either).
 */
export function sharedSpecifications(): readonly string[] {
  return packageSpecs(join(import.meta.dir, '..'), ROOT)
    .map((path) => slashPath(relative(ROOT, path)))
    .filter((uri) =>
      SHARED_SPECIFICATION_KINDS.some((kind) => uri.endsWith(kind))
    );
}

/**
 * Declare, beside the run's evidence (`HARNESS_REPORT_DIR`, set by
 * `test:spec`), which games every shared specification must have a verdict
 * of its own for, so the conformance report holds each game × specification
 * cell to its own evidence. Outside a spec run there is nothing to declare.
 */
export function declareRequiredGames(): void {
  const reportDir = process.env['HARNESS_REPORT_DIR'];
  if (reportDir === undefined || reportDir === '') return;
  recordVariantRequirements(reportDir, {
    packageName: '@libs/games-harness-ts',
    ...requiredGames(sharedSpecifications(), CONFORMANCE_GAMES),
  });
}

/**
 * The runs of a shared specification, one per game it holds for: the
 * variant id is the game's id (its evidence, `scenario:<scenario> [<id>]`,
 * `trace:<n> [<id>]`) and the label its name (its test, `<scenario>
 * [<label>]`), so each game's result is its own.
 */
export function conformanceVariants(
  specUri: string
): readonly { readonly id: string; readonly label: string }[] {
  return gamesHeldTo(specUri).map((game) => ({
    id: game.shared.id,
    label: game.label,
  }));
}

/**
 * The conformance game a run is for, by the variant its runner gave it (a
 * scenario's or a model trace's): `run` names it in the failure.
 */
export function conformanceGameOf(
  variant: { readonly id: string } | undefined,
  run: string
): HarnessGame {
  const game = CONFORMANCE_GAMES.find(
    (candidate) => candidate.shared.id === variant?.id
  );
  if (game === undefined) throw new Error(`${run}: no game for this run`);
  return game;
}

export function turnConformanceGameOf(
  variant: { readonly id: string } | undefined,
  run: string
): TurnHarnessGame {
  const game = conformanceGameOf(variant, run);
  if (!isTurnHarnessGame(game))
    throw new Error(`${run}: ${game.label} has no turn capability`);
  return game;
}

/**
 * One world offering every conformance game and seeding its known puzzles.
 */
export const CONFORMANCE_SYSTEM = gameSystem('games', CONFORMANCE_GAMES, {
  knownPuzzles: true,
});

export function openConformanceHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openGameHarness(CONFORMANCE_SYSTEM, options);
}
