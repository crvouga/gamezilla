import { test as bunTest, describe } from 'bun:test';
import { basename, dirname, join } from 'node:path';
import type {
  HarnessGame,
  SimulationHarnessGame,
  TurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import {
  isSimulationHarnessGame,
  isTurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import type {
  ConformanceArea,
  ConformanceNeed,
  PlannedCodeSuite,
} from '@libs/games-harness-ts/game-conformance';
import {
  CONFORMANCE_AREAS,
  offersAll,
} from '@libs/games-harness-ts/game-conformance';
import { CONFORMANCE_GAMES } from '../conformance-world';

export function suiteArea(suiteFile: string): ConformanceArea {
  const area = basename(dirname(suiteFile));
  if (!(CONFORMANCE_AREAS as readonly string[]).includes(area))
    throw new Error(
      `${suiteFile}: a conformance suite lives in tests/conformance/<${CONFORMANCE_AREAS.join('|')}>/`
    );
  return area as ConformanceArea;
}

export function suiteName(suiteFile: string): string {
  return basename(suiteFile).replace(/\.test\.tsx?$/, '');
}

export function suiteId(suiteFile: string): string {
  return `conformance/${suiteArea(suiteFile)}/${suiteName(suiteFile)}`;
}

let planning: Map<
  string,
  Pick<PlannedCodeSuite, 'registers' | 'needs'>
> | null = null;

const REFUSED_INSIDE_A_TEST = /inside a test/;

function registersCase(
  suiteFile: string,
  game: HarnessGame,
  suite: (game: HarnessGame) => void
): boolean {
  try {
    suite(game);
    return false;
  } catch (error) {
    if (error instanceof Error && REFUSED_INSIDE_A_TEST.test(error.message))
      return true;
    throw new Error(
      `${suiteId(suiteFile)} [${game.shared.id}]: planning failed`,
      {
        cause: error,
      }
    );
  }
}

export function forEveryGame(
  suiteFile: string,
  suite: (game: HarnessGame) => void,
  needs: readonly ConformanceNeed[] = []
): void {
  const area = suiteArea(suiteFile);
  const bound = CONFORMANCE_GAMES.filter((candidate) =>
    offersAll(candidate, [area, ...needs])
  );
  if (planning !== null) {
    const registers: Record<string, boolean> = {};
    for (const game of bound)
      registers[game.shared.id] = registersCase(suiteFile, game, suite);
    planning.set(suiteId(suiteFile), { registers, needs });
    return;
  }
  for (const game of bound)
    describe(`${game.label} › ${area} › ${suiteName(suiteFile)}`, () =>
      suite(game));
}

export function forEveryTurnGame(
  suiteFile: string,
  suite: (game: TurnHarnessGame) => void,
  needs: readonly ConformanceNeed[] = []
): void {
  forEveryGame(
    suiteFile,
    (game) => {
      if (!isTurnHarnessGame(game))
        throw new Error(`${game.label}: turn fixtures are missing`);
      suite(game);
    },
    ['turns', ...needs]
  );
}

export function forEverySimulationGame(
  suiteFile: string,
  suite: (game: SimulationHarnessGame) => void,
  needs: readonly ConformanceNeed[] = []
): void {
  forEveryGame(
    suiteFile,
    (game) => {
      if (!isSimulationHarnessGame(game))
        throw new Error(`${game.label}: simulation fixtures are missing`);
      suite(game);
    },
    ['simulation', ...needs]
  );
}

export function planCodeSuites(
  tests: string
): Promise<readonly PlannedCodeSuite[]> {
  let plan = plannedSuites.get(tests);
  if (plan === undefined) {
    plan = readPlan(tests);
    plannedSuites.set(tests, plan);
  }
  return plan;
}

const plannedSuites = new Map<string, Promise<readonly PlannedCodeSuite[]>>();

async function readPlan(tests: string): Promise<readonly PlannedCodeSuite[]> {
  try {
    bunTest('the conformance plan is read inside a test', () => {
      throw new Error('call planCodeSuites inside a test body');
    });
  } catch {}
  const files = [
    ...new Bun.Glob('conformance/*/*.test.{ts,tsx}').scanSync(tests),
  ].sort();
  const plans = new Map<
    string,
    Pick<PlannedCodeSuite, 'registers' | 'needs'>
  >();
  planning = plans;
  try {
    for (const file of files) await import(`${join(tests, file)}?plan`);
  } finally {
    planning = null;
  }
  return files.map((file) => {
    const path = join(tests, file);
    return {
      id: suiteId(path),
      area: suiteArea(path),
      ...plans.get(suiteId(path)),
      registers: plans.get(suiteId(path))?.registers ?? null,
    };
  });
}
