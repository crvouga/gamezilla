import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { isTurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameCapability } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  GAME_CAPABILITIES,
  gameSides,
  offeredCapabilities,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  executionGameProblems,
  suiteCaseProblems,
} from './conformance-enrollment';
import { loadSpecificationNeeds } from './load-specification-needs';

export const CONFORMANCE_AREAS = [
  'rules',
  'simulation',
  ...GAME_CAPABILITIES,
] as const;
export type ConformanceArea = (typeof CONFORMANCE_AREAS)[number];

export const GAME_TRAITS = {
  'two seats': (game: HarnessGame) =>
    gameSides(game.shared.registration.rules).length === 2,
  'more than two seats': (game: HarnessGame) =>
    gameSides(game.shared.registration.rules).length > 2,
  'four seats': (game: HarnessGame) =>
    gameSides(game.shared.registration.rules).length === 4,
  'rotating turns': (game: HarnessGame) =>
    isTurnHarnessGame(game) &&
    game.shared.turnGame.rules.turnOrder !== 'rules' &&
    game.shared.turnGame.rules.hands?.commit === undefined,
  'secret choices': (game: HarnessGame) =>
    isTurnHarnessGame(game) &&
    game.shared.turnGame.rules.hands?.commit !== undefined,
  'a shared victory': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.fixtures.sharedVictories !== undefined,
  'clock choices': (game: HarnessGame) =>
    game.shared.capabilities.matchmaking?.clockChoices === true,
  'no clock choices': (game: HarnessGame) =>
    game.shared.capabilities.matchmaking !== undefined &&
    game.shared.capabilities.matchmaking.clockChoices === undefined,
  turns: (game: HarnessGame) => game.shared.turnGame !== undefined,
  'no turns': (game: HarnessGame) => game.shared.turnGame === undefined,
  simulation: (game: HarnessGame) =>
    game.shared.registration.simulation !== undefined,
  'a puzzle opponent': (game: HarnessGame) => {
    const puzzles = game.shared.registration.capabilities.puzzles;
    return puzzles !== undefined && puzzleLineLayout(puzzles).solverStep === 2;
  },
  'a side that cannot win': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.fixtures.secondSideCannotWin !== undefined,
  "a draw by the game's own rules": (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.fixtures.drawByRules !== undefined,
  'a private setup': (game: HarnessGame) =>
    game.shared.registration.rules.setup !== undefined,
  'played on one device': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.shared.turnGame.rules.setup === undefined,
  'a bot choosing among legal moves': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.shared.turnGame.rules.hands === undefined,
  'dealt hands': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.shared.turnGame.rules.hands !== undefined,
  'a seven-move victory': (game: HarnessGame) =>
    isTurnHarnessGame(game) && game.fixtures.firstSideVictory.length === 7,
  'a puzzle file': (game: HarnessGame) =>
    game.shared.registration.capabilities.puzzles?.source !== undefined,
  'a known puzzle won another way': (game: HarnessGame) =>
    isTurnHarnessGame(game) &&
    game.fixtures.puzzles?.some(
      (fixture) => fixture.wonAnotherWay !== undefined
    ) === true,
} as const satisfies Readonly<Record<string, (game: HarnessGame) => boolean>>;
export type GameTrait = keyof typeof GAME_TRAITS;

export type ConformanceNeed = GameCapability | GameTrait;

function isTrait(need: string): need is GameTrait {
  return Object.hasOwn(GAME_TRAITS, need);
}

export function capabilitiesOf(
  needs: readonly ConformanceNeed[]
): readonly GameCapability[] {
  return needs.filter((need): need is GameCapability => !isTrait(need));
}

function isNeedName(value: string): value is ConformanceNeed {
  const capabilityNames: readonly string[] = GAME_CAPABILITIES;
  return capabilityNames.includes(value) || Object.hasOwn(GAME_TRAITS, value);
}

export const SHARED_SPECIFICATIONS: Readonly<
  Record<string, readonly ConformanceNeed[]>
> = await loadSpecificationNeeds(isNeedName);

export const SHARED_SPECIFICATION_KINDS = [
  '.feature',
  '.dmn',
  '.openslo.yaml',
] as const;

export function sharedSpecificationStem(specUri: string): string {
  const file = specUri.replace(/^.*\//, '');
  const kind = SHARED_SPECIFICATION_KINDS.find((ending) =>
    file.endsWith(ending)
  );
  if (kind === undefined)
    throw new Error(`${specUri}: not a specification a game is held to`);
  return file.slice(0, -kind.length);
}

export function sharedSpecificationNeeds(
  specUri: string
): readonly ConformanceNeed[] {
  const needs = SHARED_SPECIFICATIONS[sharedSpecificationStem(specUri)];
  if (needs === undefined)
    throw new Error(
      `${specUri}: list the capabilities it shows in SHARED_SPECIFICATIONS (@libs/games-harness-ts/game-conformance)`
    );
  return needs;
}

export function offersAll(
  game: HarnessGame,
  needs: readonly (ConformanceNeed | 'rules')[]
): boolean {
  const offered = offeredCapabilities(game.shared.registration);
  return needs.every((need) =>
    need === 'rules'
      ? true
      : isTrait(need)
        ? GAME_TRAITS[need](game)
        : offered.includes(need)
  );
}

export function specificationGames<Game extends HarnessGame>(
  specUri: string,
  games: readonly Game[]
): readonly Game[] {
  const needs = sharedSpecificationNeeds(specUri);
  return games.filter((game) => offersAll(game, needs));
}

export function requiredGames(
  specUris: readonly string[],
  games: readonly HarnessGame[]
): {
  readonly variants: readonly string[];
  readonly required: Readonly<Record<string, readonly string[]>>;
} {
  return {
    variants: games.map((game) => game.shared.id),
    required: Object.fromEntries(
      specUris.map((uri) => [
        uri,
        specificationGames(uri, games).map((game) => game.shared.id),
      ])
    ),
  };
}

export type ConformanceSuite = {
  readonly id: string;
  readonly area: ConformanceArea;
  readonly binds: (game: HarnessGame) => boolean;
};

export type PlannedCodeSuite = {
  readonly id: string;
  readonly area: ConformanceArea;
  readonly needs?: readonly ConformanceNeed[];
  readonly registers: Readonly<Record<string, boolean>> | null;
};

export function codeConformanceSuites(
  planned: readonly PlannedCodeSuite[]
): readonly ConformanceSuite[] {
  return planned.map((suite) => ({
    id: suite.id,
    area: suite.area,
    binds: (game) => suite.registers?.[game.shared.id] === true,
  }));
}

export function specificationConformanceSuites(
  specUris: readonly string[],
  table: Readonly<Record<string, readonly string[]>> = SHARED_SPECIFICATIONS
): readonly ConformanceSuite[] {
  return specUris.flatMap((uri) => {
    const needs = table[sharedSpecificationStem(uri)];
    if (needs === undefined || !needs.every(isNeed)) return [];
    return capabilitiesOf(needs).map((area) => ({
      id: uri,
      area,
      binds: (game: HarnessGame) => offersAll(game, needs),
    }));
  });
}

const GAME_CAPABILITY_NAMES: readonly string[] = GAME_CAPABILITIES;

function cellAt<T>(cells: readonly T[], index: number): T {
  const cell = cells[index];
  if (cell === undefined) {
    throw new Error(`expected table cell ${index} to be present`);
  }
  return cell;
}

function isNeed(need: string): need is ConformanceNeed {
  return GAME_CAPABILITY_NAMES.includes(need) || isTrait(need);
}

export type ConformanceCell =
  | { readonly status: 'unsupported' }
  | { readonly status: 'bound'; readonly suites: readonly string[] }
  | { readonly status: 'missing' };

export type ConformanceRow = {
  readonly game: string;
  readonly cells: Readonly<Record<ConformanceArea, ConformanceCell>>;
};

export function conformanceMatrix(
  games: readonly HarnessGame[],
  suites: readonly ConformanceSuite[]
): readonly ConformanceRow[] {
  return games.map((game) => {
    const cell = (area: ConformanceArea): ConformanceCell => {
      if (!offersAll(game, [area])) return { status: 'unsupported' };
      const bound = suites
        .filter((suite) => suite.area === area && suite.binds(game))
        .map((suite) => suite.id);
      return bound.length === 0
        ? { status: 'missing' }
        : { status: 'bound', suites: bound };
    };
    return {
      game: game.label,
      cells: conformanceCells(cell),
    };
  });
}

function conformanceCells(
  cell: (area: ConformanceArea) => ConformanceCell
): Record<ConformanceArea, ConformanceCell> {
  return {
    rules: cell('rules'),
    simulation: cell('simulation'),
    'vs-human': cell('vs-human'),
    'vs-bot': cell('vs-bot'),
    matchmaking: cell('matchmaking'),
    history: cell('history'),
    puzzles: cell('puzzles'),
  };
}

export function enrollmentProblems(
  registered: readonly { readonly id: string }[],
  harness: readonly HarnessGame[]
): readonly string[] {
  const out: string[] = [];
  const harnessIds = new Set(harness.map((game) => game.shared.id));
  const registeredIds = new Set(registered.map((game) => game.id));
  for (const game of registered)
    if (!harnessIds.has(game.id))
      out.push(
        `"${game.id}" is in PLAYABLE_GAME_DEFINITIONS but not HARNESS_GAMES — add its HarnessGame to HARNESS_GAMES (@libs/games-harness-ts/harness-games) so the shared suites hold it`
      );
  for (const game of harness)
    if (!registeredIds.has(game.shared.id))
      out.push(
        `"${game.shared.id}" (${game.label}) is in HARNESS_GAMES but not PLAYABLE_GAME_DEFINITIONS — register its defineGame value, or list a test-only game beside the reference game (tests/conformance-world.ts)`
      );
  if (out.length > 0) return out;
  for (const [index, game] of harness.entries()) {
    const definition = registered[index];
    if (definition?.id !== game.shared.id)
      out.push(
        `HARNESS_GAMES[${String(index)}] is "${game.shared.id}" but PLAYABLE_GAME_DEFINITIONS[${String(index)}] is "${String(definition?.id)}" — list the harness games in registry order`
      );
    else if (definition !== game.shared)
      out.push(
        `"${game.shared.id}": HARNESS_GAMES holds another definition than PLAYABLE_GAME_DEFINITIONS registers — use the registered defineGame value itself`
      );
  }
  return out;
}

export function specificationTableProblems(
  table: Readonly<Record<string, readonly string[]>>,
  specUris: readonly string[]
): readonly string[] {
  const out: string[] = [];
  const stems = new Set(specUris.map(sharedSpecificationStem));
  for (const uri of specUris)
    if (table[sharedSpecificationStem(uri)] === undefined)
      out.push(
        `${uri}: list the capabilities it shows in SHARED_SPECIFICATIONS (@libs/games-harness-ts/game-conformance)`
      );
  const traits = Object.keys(GAME_TRAITS).join(', ');
  for (const [stem, needs] of Object.entries(table)) {
    const entry = `SHARED_SPECIFICATIONS["${stem}"]`;
    if (!stems.has(stem))
      out.push(
        `${entry} names no specification in specs/games — remove it, or restore the specification`
      );
    if (needs.length === 0)
      out.push(`${entry} lists nothing — list the capabilities it shows`);
    for (const need of needs)
      if (!isNeed(need))
        out.push(
          `${entry} lists "${need}", which is neither a capability (${GAME_CAPABILITIES.join(', ')}) nor a trait (${traits})`
        );
    if (needs.length > 0 && capabilitiesOf(needs.filter(isNeed)).length === 0)
      out.push(
        `${entry} lists no capability — a specification counts toward the capabilities it shows`
      );
  }
  return out;
}

export function emptySuiteProblems(
  planned: readonly PlannedCodeSuite[]
): readonly string[] {
  return planned.flatMap((suite) => {
    if (suite.registers === null)
      return [
        `${suite.id} never calls forEveryGame — a conformance suite registers its cases through forEveryGame(import.meta.path, …)`,
      ];
    const bound = Object.keys(suite.registers);
    return bound.length > 0 &&
      bound.every((game) => suite.registers?.[game] !== true)
      ? [
          `${suite.id} registers no case for any game it binds (${bound.join(', ')}) — add its tests inside forEveryGame, or delete it`,
        ]
      : [];
  });
}

export function missingEvidenceProblems(
  rows: readonly ConformanceRow[]
): readonly string[] {
  return rows.flatMap((row) =>
    CONFORMANCE_AREAS.filter(
      (area) => row.cells[area].status === 'missing'
    ).map((area) =>
      area === 'rules'
        ? `${row.game} is held to no rules suite — every game is; add one under tests/conformance/rules/`
        : `${row.game} offers ${area} but no shared suite or specification requires a case of it — add a suite under tests/conformance/${area}/ or list a specs/games specification showing it in SHARED_SPECIFICATIONS`
    )
  );
}

export type ConformancePlan = {
  readonly registered: readonly { readonly id: string }[];
  readonly harness: readonly HarnessGame[];
  readonly games: readonly HarnessGame[];
  readonly codeSuites: readonly PlannedCodeSuite[];
  readonly specifications: readonly string[];
  readonly table: Readonly<Record<string, readonly string[]>>;
};

export function planConformance(plan: ConformancePlan): {
  readonly matrix: readonly ConformanceRow[];
  readonly problems: readonly string[];
} {
  const matrix = conformanceMatrix(plan.games, [
    ...codeConformanceSuites(plan.codeSuites),
    ...specificationConformanceSuites(plan.specifications, plan.table),
  ]);
  return {
    matrix,
    problems: [
      ...enrollmentProblems(plan.registered, plan.harness),
      ...executionGameProblems(plan.harness, plan.games),
      ...specificationTableProblems(plan.table, plan.specifications),
      ...emptySuiteProblems(plan.codeSuites),
      ...plan.codeSuites.flatMap((suite) =>
        suiteCaseProblems(
          suite,
          plan.games
            .filter((game) =>
              offersAll(game, [suite.area, ...(suite.needs ?? [])])
            )
            .map((game) => game.shared.id)
        )
      ),
      ...missingEvidenceProblems(matrix),
    ],
  };
}

export function formatConformanceMatrix(
  rows: readonly ConformanceRow[]
): string {
  const header = ['game', ...CONFORMANCE_AREAS];
  const lines = rows.map((row) => [
    row.game,
    ...CONFORMANCE_AREAS.map((area) => {
      const cell = row.cells[area];
      return cell.status === 'unsupported'
        ? '—'
        : cell.status === 'missing'
          ? 'MISSING'
          : `${String(cell.suites.length)} suite${cell.suites.length === 1 ? '' : 's'}`;
    }),
  ]);
  const widths = header.map((_, column) =>
    Math.max(...[header, ...lines].map((line) => cellAt(line, column).length))
  );
  const render = (line: readonly string[]) =>
    `| ${line.map((text, column) => text.padEnd(cellAt(widths, column))).join(' | ')} |`;
  return [
    render(header),
    render(widths.map((width) => '-'.repeat(width))),
    ...lines.map(render),
  ].join('\n');
}
