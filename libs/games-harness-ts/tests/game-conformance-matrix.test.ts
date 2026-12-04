import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type { ConformanceSuite } from '@libs/games-harness-ts/game-conformance';
import {
  CONFORMANCE_AREAS,
  codeConformanceSuites,
  conformanceMatrix,
  formatConformanceMatrix,
  offersAll,
  planConformance,
  SHARED_SPECIFICATION_KINDS,
  SHARED_SPECIFICATIONS,
  sharedSpecificationNeeds,
  specificationConformanceSuites,
} from '@libs/games-harness-ts/game-conformance';
import { HARNESS_GAMES } from '@libs/games-harness-ts/harness-games';
import { PLAYABLE_GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { isLiveObjectiveSource } from '@pkgs/openslo-shared-ts/live';
import { planCodeSuites } from './conformance/game-suite';
import {
  CONFORMANCE_GAMES,
  gamesHeldTo,
  sharedSpecifications,
} from './conformance-world';
import { present } from './present-value';
import { COUNTING_RACE_GAME } from './reference-game/counting-race-game';

const TESTS = import.meta.dir;
const SPECS_GAMES = join(TESTS, '../../../specs/games');
async function suites(): Promise<readonly ConformanceSuite[]> {
  return [
    ...codeConformanceSuites(await planCodeSuites(TESTS)),
    ...specificationConformanceSuites(sharedSpecifications()),
  ];
}

test('the conformance plan is complete: enrollment, the specification table, every suite and every offered capability', async () => {
  const { matrix, problems } = planConformance({
    registered: PLAYABLE_GAME_DEFINITIONS,
    harness: HARNESS_GAMES,
    games: CONFORMANCE_GAMES,
    codeSuites: await planCodeSuites(TESTS),
    specifications: sharedSpecifications(),
    table: SHARED_SPECIFICATIONS,
  });
  process.stdout.write(`\n${formatConformanceMatrix(matrix)}\n\n`);
  expect(problems).toEqual([]);
});

// regression: games-conformance-live-objective
test('a live objective of specs/games, measured only against a deployment, binds no game', () => {
  const live = [...new Bun.Glob('*.openslo.yaml').scanSync(SPECS_GAMES)]
    .filter((file) =>
      isLiveObjectiveSource(readFileSync(join(SPECS_GAMES, file), 'utf8'))
    )
    .map((file) => `specs/games/${file}`);
  expect(live.length).toBeGreaterThan(0);
  for (const uri of live) expect(sharedSpecifications()).not.toContain(uri);
});

test('every code suite registers every eligible game, with unsupported areas owing no cases', async () => {
  const planned = await planCodeSuites(TESTS);
  expect(planned.length).toBeGreaterThan(0);
  for (const suite of planned) {
    expect(suite.registers).not.toBeNull();
    const eligible = CONFORMANCE_GAMES.filter((game) =>
      offersAll(game, [suite.area, ...(suite.needs ?? [])])
    );
    expect(Object.keys(suite.registers ?? {}).sort()).toEqual(
      eligible.map((game) => game.shared.id).sort()
    );
    for (const game of eligible)
      expect(suite.registers?.[game.shared.id]).toBe(true);
  }
});

test('a decision table and objective are listed like features', () => {
  const kinds = new Set(
    sharedSpecifications().map((uri) =>
      SHARED_SPECIFICATION_KINDS.find((kind) => uri.endsWith(kind))
    )
  );
  expect([...kinds].sort()).toEqual([...SHARED_SPECIFICATION_KINDS].sort());
});

test('an unlisted shared specification fails, whatever its kind', () => {
  for (const kind of SHARED_SPECIFICATION_KINDS)
    expect(() =>
      sharedSpecificationNeeds(`specs/games/never-listed${kind}`)
    ).toThrow('list the capabilities it shows in SHARED_SPECIFICATIONS');
  expect(() => sharedSpecificationNeeds('specs/games/notes.txt')).toThrow(
    'not a specification a game is held to'
  );
});

test('every area the platform offers has a shared suite', async () => {
  const all = await suites();
  for (const area of CONFORMANCE_AREAS)
    expect(all.some((suite) => suite.area === area)).toBe(true);
});

test('what a game does not offer is unsupported, not untested', async () => {
  const [row] = conformanceMatrix([COUNTING_RACE_GAME], await suites());
  const statuses = Object.fromEntries(
    CONFORMANCE_AREAS.map((area) => [
      area,
      present(row, 'row').cells[area].status,
    ])
  );
  expect(statuses).toEqual({
    rules: 'bound',
    simulation: 'unsupported',
    'vs-human': 'bound',
    'vs-bot': 'bound',
    matchmaking: 'unsupported',
    history: 'bound',
    puzzles: 'bound',
  });
});

test('an offered capability without a suite is missing evidence', async () => {
  const [row] = conformanceMatrix(
    [COUNTING_RACE_GAME],
    (await suites()).filter((suite) => suite.area !== 'history')
  );
  expect(present(row, 'row').cells.history.status).toBe('missing');
  expect(present(row, 'row').cells.matchmaking.status).toBe('unsupported');
});

test('a shared feature binds only games offering everything it shows', async () => {
  const [row] = conformanceMatrix([COUNTING_RACE_GAME], await suites());
  const gameSessions = present(row, 'row').cells['vs-human'];
  expect(gameSessions.status).toBe('bound');
  if (gameSessions.status === 'bound') {
    expect(gameSessions.suites).toContain('specs/games/game-sessions.feature');
    expect(gameSessions.suites).not.toContain(
      'specs/games/game-choices.feature'
    );
  }
});

test('a specification needing a trait binds only games whose fixtures show it', async () => {
  const cannotWin = 'specs/games/game-session-cannot-win.feature';
  expect(sharedSpecificationNeeds(cannotWin)).toContain(
    'a side that cannot win'
  );
  expect(gamesHeldTo(cannotWin).map((game) => game.label)).toEqual(
    CONFORMANCE_GAMES.filter(
      (game) =>
        isTurnHarnessGame(game) &&
        game.fixtures.secondSideCannotWin !== undefined
    ).map((game) => game.label)
  );
  const [row] = conformanceMatrix([COUNTING_RACE_GAME], await suites());
  const gameSessions = present(row, 'row').cells['vs-human'];
  if (gameSessions.status === 'bound')
    expect(gameSessions.suites).not.toContain(cannotWin);
});

test("a draw by the game's own rules binds only games whose fixtures show one", () => {
  const rulesDraw = 'specs/games/matched-game-rules-draw.feature';
  expect(sharedSpecificationNeeds(rulesDraw)).toContain(
    "a draw by the game's own rules"
  );
  expect(gamesHeldTo(rulesDraw).map((game) => game.label)).toEqual(
    CONFORMANCE_GAMES.filter(
      (game) =>
        isTurnHarnessGame(game) &&
        game.fixtures.drawByRules !== undefined &&
        game.shared.registration.capabilities.matchmaking !== undefined
    ).map((game) => game.label)
  );
});
