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

export const CONFORMANCE_GAMES: readonly HarnessGame[] = isLiveBrowserMode(
  resolveHarnessMode()
)
  ? HARNESS_GAMES
  : [...HARNESS_GAMES, COUNTING_RACE_GAME, SOLO_COUNT_GAME, SECRET_PICK_GAME];

export function gamesHeldTo(specUri: string): readonly HarnessGame[] {
  return specificationGames(specUri, CONFORMANCE_GAMES);
}

export function turnGamesHeldTo(specUri: string): readonly TurnHarnessGame[] {
  return gamesHeldTo(specUri).map((game) => {
    if (!isTurnHarnessGame(game))
      throw new Error(`${specUri}: ${game.label} has no turn capability`);
    return game;
  });
}

const ROOT = join(import.meta.dir, '../../..');

export function sharedSpecifications(): readonly string[] {
  return packageSpecs(join(import.meta.dir, '..'), ROOT)
    .map((path) => slashPath(relative(ROOT, path)))
    .filter((uri) =>
      SHARED_SPECIFICATION_KINDS.some((kind) => uri.endsWith(kind))
    );
}

export function declareRequiredGames(): void {
  const reportDir = process.env['HARNESS_REPORT_DIR'];
  if (reportDir === undefined || reportDir === '') return;
  recordVariantRequirements(reportDir, {
    packageName: '@libs/games-harness-ts',
    ...requiredGames(sharedSpecifications(), CONFORMANCE_GAMES),
  });
}

export function conformanceVariants(
  specUri: string
): readonly { readonly id: string; readonly label: string }[] {
  return gamesHeldTo(specUri).map((game) => ({
    id: game.shared.id,
    label: game.label,
  }));
}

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

export const CONFORMANCE_SYSTEM = gameSystem('games', CONFORMANCE_GAMES, {
  knownPuzzles: true,
});

export function openConformanceHarness(
  options?: OpenHarnessOptions
): Promise<OpenHarness> {
  return openGameHarness(CONFORMANCE_SYSTEM, options);
}
