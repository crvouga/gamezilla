import { join } from 'node:path';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  CONFORMANCE_AREAS,
  type ConformanceArea,
  offersAll,
  specificationGames,
} from '@libs/games-harness-ts/game-conformance';
import { offeredCapabilities } from '@pkgs/turn-game-shared-ts/game-rules';
import { planCodeSuites } from '../conformance/game-suite';
import { sharedSpecifications } from '../conformance-world';

export const TAKES_TURNS_LAW =
  'the first side moves first and every action passes the turn to the next declared side';

export function inheritedSpecifications(
  game: TurnHarnessGame
): readonly string[] {
  return sharedSpecifications().filter(
    (uri) => specificationGames(uri, [game]).length === 1
  );
}

export async function inheritedCodeSuites(
  game: TurnHarnessGame
): Promise<readonly string[]> {
  const planned = await planCodeSuites(join(import.meta.dir, '..'));
  return planned
    .filter((suite) => offersAll(game, [suite.area, ...(suite.needs ?? [])]))
    .map((suite) => suite.id);
}

export function areasOf(game: TurnHarnessGame): {
  readonly bound: readonly ConformanceArea[];
  readonly unsupported: readonly ConformanceArea[];
} {
  const offered = offeredCapabilities(game.shared.turnGame);
  const bound = CONFORMANCE_AREAS.filter(
    (area) => area === 'rules' || offered.includes(area)
  );
  return {
    bound,
    unsupported: CONFORMANCE_AREAS.filter((area) => !bound.includes(area)),
  };
}
