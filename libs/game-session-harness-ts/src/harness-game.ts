import type { GameClientRegistration } from '@libs/game-menu-client-ts/game-client';
import { assertGameClientDefinitions } from '@libs/game-menu-client-ts/game-client';
import type {
  GameRegistration,
  TurnGameDefinition,
} from '@libs/game-session-shared-ts/game-definition';
import { assertGameDefinitions } from '@libs/game-session-shared-ts/game-definition';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { HarnessSlice } from '@libs/harness-ts/slices';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { CatalogAction } from '@pkgs/harness-root-shared-ts/effect';
import type { TableCue } from '@pkgs/turn-game-shared-ts/game-cue';
import type {
  DealtHandsRules,
  GameRules,
  GameSetups,
  GameSide,
  TurnGameCapabilities,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  GAME_SIDES,
  gameSides,
  offeredCapabilities,
  winningSides,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { KnownPuzzles, PuzzleFixture } from './known-puzzles';
import { assertKnownPuzzles, assertMorePuzzles } from './known-puzzles';
import {
  type KnownDeal,
  playedRulesOf,
  publicPosition,
  recordedLine,
  scriptedRandom,
} from './played-rules';
import {
  assertPuzzleFileFixtures,
  type PuzzleFileFixtures,
} from './puzzle-file-fixtures';
import {
  assertSimulationFixtures,
  type SimulationHarnessFixtures,
} from './simulation-fixtures';

type RulesFixtures = {
  readonly firstSideVictory: readonly string[];
  readonly firstSideVictoryLabels: readonly string[];
  readonly refusedOpenings: readonly string[];
  readonly secondSideCannotWin?: readonly string[];
  readonly drawByRules?: readonly string[];
  readonly sharedVictories?: {
    readonly shared: readonly string[];
    readonly alone: readonly string[];
  };
  readonly setups?: GameSetups;
  readonly knownDeal?: KnownDeal;
};

export type PuzzleFixtureObligation<C> = 'puzzles' extends keyof C
  ? undefined extends C['puzzles' & keyof C]
    ? { readonly puzzles?: KnownPuzzles; readonly morePuzzles?: MorePuzzles }
    : { readonly puzzles: KnownPuzzles; readonly morePuzzles?: MorePuzzles }
  : { readonly puzzles?: never; readonly morePuzzles?: never };

export type MorePuzzles = readonly PuzzleFixture[];

export type GameFixtures<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = RulesFixtures & PuzzleFixtureObligation<C>;

export type ReadGameRecord = {
  readonly firstSide: string | null;
  readonly secondSide: string | null;
  readonly participants?: readonly string[];
  readonly result: GameSide | 'draw' | null;
  readonly clockChoice: string | null;
  readonly moves: readonly string[];
};

export type PlayableGame<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = {
  readonly label: string;
  readonly shared: TurnGameDefinition<C>;
  readonly fixtures: GameFixtures<C>;
};

export type PuzzleSoundKind =
  | 'move'
  | 'correct move'
  | 'wrong move'
  | 'end'
  | 'solved'
  | 'rating';

export const HEARD_PUZZLE_SOUNDS: readonly PuzzleSoundKind[] = ['move', 'end'];

type ConfigurationFixtures = {
  readonly configurationChoices?: readonly [string, string];
};

export type TurnHarnessGame<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = PlayableGame<C> &
  ConfigurationFixtures & {
    readonly simulationFixtures?: SimulationHarnessFixtures;
    readonly client: GameClientRegistration<GameRegistration>;
    readonly slice?: HarnessSlice;
    readonly actions?: readonly CatalogAction<ProductHarness>[];
    readonly readRecord?: (record: string) => ReadGameRecord;
    readonly puzzleSounds?: Readonly<Record<string, PuzzleSoundKind>>;
    readonly puzzleFile?: PuzzleFileFixtures;
    readonly cueExamples?: readonly (readonly TableCue[])[];
  };

export type SimulationHarnessGame<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = ConfigurationFixtures & {
  readonly label: string;
  readonly shared: GameRegistration<C>;
  readonly client: GameClientRegistration<GameRegistration>;
  readonly simulationFixtures: SimulationHarnessFixtures;
  readonly slice?: HarnessSlice;
  readonly actions?: readonly CatalogAction<ProductHarness>[];
  readonly readRecord?: (record: string) => Omit<ReadGameRecord, 'moves'>;
};

export type HarnessGame<C extends TurnGameCapabilities = TurnGameCapabilities> =
  | TurnHarnessGame<C>
  | SimulationHarnessGame<C>;

export function isTurnHarnessGame<C extends TurnGameCapabilities>(
  game: HarnessGame<C>
): game is TurnHarnessGame<C> {
  return game.shared.turnGame !== undefined && 'fixtures' in game;
}

export function isSimulationHarnessGame<C extends TurnGameCapabilities>(
  game: HarnessGame<C>
): game is SimulationHarnessGame<C> {
  return (
    game.shared.registration.simulation !== undefined &&
    game.simulationFixtures !== undefined
  );
}

export function assertHarnessGame<C extends TurnGameCapabilities>(
  game: TurnHarnessGame<C>
): TurnHarnessGame<C>;
export function assertHarnessGame<C extends TurnGameCapabilities>(
  game: SimulationHarnessGame<C>
): SimulationHarnessGame<C>;
export function assertHarnessGame<C extends TurnGameCapabilities>(
  game: HarnessGame<C>
): HarnessGame<C>;
export function assertHarnessGame<C extends TurnGameCapabilities>(
  game: HarnessGame<C>
): HarnessGame<C> {
  const fail = (problem: string): never => {
    throw new Error(`${game.label}: ${problem}`);
  };
  assertGameDefinitions(`${game.label}: shared`, [game.shared]);
  assertGameClientDefinitions(`${game.label}: client`, [game.client]);
  if (game.shared.id !== game.client.id)
    fail('its shared and client definitions name different games');
  if (game.shared.turnGame !== undefined && !isTurnHarnessGame(game))
    fail('turn rules require independent turn fixtures');
  if (isTurnHarnessGame(game)) assertTurnHarnessGame(game);
  assertConfigurationChoices(game, fail);
  const simulation = game.shared.registration.simulation;
  if (simulation === undefined) {
    if (game.simulationFixtures !== undefined)
      fail('only a simulation supplies simulation fixtures');
  } else {
    assertSimulationGame(game, simulation, fail);
  }
  return game;
}

function assertSimulationGame(
  game: HarnessGame,
  simulation: RegisteredSimulation,
  fail: (problem: string) => never
): void {
  const fixtures = game.simulationFixtures;
  if (fixtures === undefined)
    return fail('a simulation supplies independent examples');
  assertSimulationFixtures(simulation, fixtures, fail);
  if (
    game.shared.capabilities.matchmaking !== undefined &&
    game.shared.capabilities.history !== undefined &&
    game.readRecord === undefined
  )
    fail('a game whose matched games offer a game record reads it back');
}

function assertConfigurationChoices(
  game: HarnessGame,
  fail: (problem: string) => never
): void {
  const configuration = game.shared.registration.rules.configuration;
  const choices = game.configurationChoices;
  if ((configuration === undefined) !== (choices === undefined))
    fail('name two game options exactly when the game offers options');
  if (configuration === undefined || choices === undefined) return;
  const initial = game.shared.registration.rules.initial();
  const [first, second] = choices.map((choice) =>
    configuration.apply(initial, choice)
  );
  if (first == null || second == null) fail('a named game option is refused');
  if (first === second) fail('the two named game options are the same game');
}

function assertTurnHarnessGame<C extends TurnGameCapabilities>(
  harnessGame: TurnHarnessGame<C>
): TurnHarnessGame {
  const game: TurnHarnessGame = harnessGame;
  const rules = game.shared.turnGame.rules;
  const fail = (problem: string) => {
    throw new Error(`${game.label}: ${problem}`);
  };
  assertGameDefinitions(`${game.label}: shared`, [game.shared]);
  assertGameClientDefinitions(`${game.label}: client`, [game.client]);
  if (game.shared.id !== game.client.id || game.shared.id !== rules.id)
    fail(
      `its definitions name different games (defineGame "${game.shared.id}", defineGameClient "${game.client.id}", rules "${rules.id}") — give defineGameClient this game's defineGame value as its shared`
    );
  assertPuzzlesAgree(game, fail);
  assertPuzzleFile(game, fail);
  assertKnownSetups(game, fail);
  assertKnownDeal(game, fail);
  const played = playedRulesOf(game);
  assertOpenings(game, played, fail);
  assertMoveNamesAndRecord(game, fail);
  assertCueExamples(game, fail);
  assertOptionalLines(game, fail);
  assertFirstSideVictory(game, played, fail);
  return game;
}

function assertOpenings(
  game: TurnHarnessGame,
  played: GameRules,
  fail: (problem: string) => void
): void {
  const { firstSideVictory, refusedOpenings } = game.fixtures;
  if (firstSideVictory.length < gameSides(game.shared.turnGame.rules).length)
    fail('the first-side victory needs a move by each side');
  if (refusedOpenings.length === 0)
    fail('name at least one opening its rules refuse');
  for (const action of refusedOpenings)
    if (played.play(played.initial(), action, '', []) !== null)
      fail(`the refused opening ${action} is accepted`);
}

function assertOptionalLines(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const cannotWin = game.fixtures.secondSideCannotWin;
  if (cannotWin !== undefined) assertCannotWinLine(game, cannotWin, fail);
  const drawn = game.fixtures.drawByRules;
  if (drawn !== undefined) assertDrawingLine(game, drawn, fail);
  const shared = game.fixtures.sharedVictories;
  if (shared !== undefined) {
    assertVictoryLine(game, shared.shared, ['white', 'red'], fail);
    assertVictoryLine(game, shared.alone, ['red'], fail);
  }
}

function assertFirstSideVictory(
  game: TurnHarnessGame,
  played: GameRules,
  fail: (problem: string) => void
): void {
  const { firstSideVictory, firstSideVictoryLabels } = game.fixtures;
  let position = played.initial();
  let history = '';
  const actions: string[] = [];
  for (const [index, action] of firstSideVictory.entries()) {
    const next = played.play(position, action, history, actions);
    if (next === null) return fail(`victory move ${action} is refused`);
    const last = index === firstSideVictory.length - 1;
    if (last !== (next.winner === 'white'))
      return fail(
        'the victory must be won by its last move, by the first side'
      );
    if (next.label !== firstSideVictoryLabels[index])
      return fail(
        `victory move ${action} is not written ${String(firstSideVictoryLabels[index])}`
      );
    position = next.position;
    history = next.history;
    actions.push(action);
  }
}

export function sameCuesEveryMove(
  victory: readonly string[],
  cues: readonly TableCue[]
): readonly (readonly TableCue[])[] {
  return victory.map(() => cues);
}

function assertCueExamples(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const examples = game.cueExamples;
  const { firstSideVictory } = game.fixtures;
  if (examples === undefined) return;
  if (examples.length !== firstSideVictory.length)
    fail('name the cues of every move of the first-side victory (cueExamples)');
  const cues = game.client.presentation?.cues;
  if (typeof cues !== 'function') return;
  const played = playedRulesOf(game);
  let position = played.initial();
  let history = '';
  const actions: string[] = [];
  for (const [index, action] of firstSideVictory.entries()) {
    const next = played.play(position, action, history, actions);
    if (next === null) return;
    const made = cues({
      before: publicPosition(position),
      after: publicPosition(next.position),
      action,
      mover: index % 2 === 0 ? 'viewer' : 'opponent',
    });
    if (made.join() !== (examples[index] ?? []).join())
      fail(
        `victory move ${action} gives the cues ${made.join(', ')}, not ${(examples[index] ?? []).join(', ')} (cueExamples)`
      );
    position = next.position;
    history = next.history;
    actions.push(action);
  }
}

function assertPuzzleFile(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const source = game.shared.registration.capabilities.puzzles?.source;
  if ((source === undefined) !== (game.puzzleFile === undefined))
    fail(
      source === undefined
        ? 'only a game offering a puzzle file names its lines (puzzleFile)'
        : 'a game offering a puzzle file names its lines (puzzleFile)'
    );
  if (source !== undefined && game.puzzleFile !== undefined)
    assertPuzzleFileFixtures(source, game.puzzleFile, fail);
}

function assertKnownSetups(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const setup = game.shared.turnGame.rules.setup;
  const known = game.fixtures.setups;
  if ((setup === undefined) !== (known === undefined))
    fail(
      setup === undefined
        ? 'only a game with private setups names known setups'
        : 'a game with private setups names one known setup for each side (fixtures.setups)'
    );
  if (setup === undefined || known === undefined) return;
  for (const side of gameSides(game.shared.turnGame.rules)) {
    const knownSetup = known[side];
    if (knownSetup === undefined || setup.accept(knownSetup) !== knownSetup)
      fail(
        `the known ${side} setup is not one complete setup as the game stores it`
      );
  }
}

function assertKnownDeal(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const rules = game.shared.turnGame.rules;
  const hands = rules.hands;
  const deal = game.fixtures.knownDeal;
  if ((hands === undefined) !== (deal === undefined))
    fail(
      hands === undefined
        ? 'only a game with dealt hands names a known deal'
        : 'a game with dealt hands names the deal its suites start from (fixtures.knownDeal)'
    );
  if (hands === undefined || deal === undefined) return;
  if (hands.deal(rules.initial(), scriptedRandom(deal.draws)) !== deal.hidden)
    fail('the known deal draws do not deal its hidden state');
  assertKnownHands(game, hands, deal, fail);
  const victory = game.fixtures.firstSideVictory;
  if (recordedLine(game, victory).length !== victory.length)
    fail('the known victory is not playable from the known deal');
}

function assertKnownHands(
  game: TurnHarnessGame,
  hands: DealtHandsRules,
  deal: KnownDeal,
  fail: (problem: string) => void
): void {
  const written = deal.hands ?? [];
  const victory = game.fixtures.firstSideVictory;
  const played = playedRulesOf(game);
  for (const [ply, expected] of written.entries()) {
    const at = played.replay(victory, ply).split('\n');
    for (const [side, hand] of Object.entries(expected)) {
      const seat = GAME_SIDES.find((candidate) => candidate === side);
      if (seat === undefined || hands.hand(at[1] ?? '', seat) !== hand)
        fail(`before victory move ${ply + 1} the ${side} hand is not ${hand}`);
    }
  }
}

function assertPuzzlesAgree(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const offered = offeredCapabilities(game.shared.turnGame).includes('puzzles');
  assertPuzzleClientAgrees(game, offered, fail);
  assertKnownPuzzlesAgree(game, offered, fail);
  assertPuzzleSoundsAgree(game, offered, fail);
  assertKnownAndMorePuzzles(game, offered, fail);
}

function assertPuzzleClientAgrees(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  if (offered !== (game.client.puzzles !== undefined))
    fail(
      offered
        ? 'the game offers puzzles but its client has no puzzles part — give defineGameClient puzzles: { Board, … }'
        : 'its client has a puzzles part but the game offers no puzzles — make the client with this definition as its shared'
    );
}

function assertKnownPuzzlesAgree(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const known = game.fixtures.puzzles;
  if (offered !== (known !== undefined))
    fail(
      known === undefined
        ? 'a game offering puzzles names known puzzles of its own (fixtures.puzzles)'
        : 'only a game offering puzzles names known puzzles'
    );
}

function assertPuzzleSoundsAgree(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const sounds = game.puzzleSounds;
  if (!offered && sounds !== undefined)
    fail('only a game offering puzzles names puzzle sounds');
  if (!offered) return;
  const named = new Set(Object.values(sounds ?? {}));
  const missing = HEARD_PUZZLE_SOUNDS.filter((kind) => !named.has(kind));
  if (missing.length > 0)
    fail(
      `a game offering puzzles names the sounds its puzzles play (puzzleSounds) — none is a ${missing.join(', ')} sound`
    );
}

function assertKnownAndMorePuzzles(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const known = game.fixtures.puzzles;
  const more = game.fixtures.morePuzzles;
  if (!offered && more !== undefined)
    fail('only a game offering puzzles names more puzzles');
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  if (known === undefined || puzzles === undefined) return;
  const facts = {
    rules: game.shared.turnGame.rules,
    puzzles,
  };
  assertKnownPuzzles(facts, known, fail);
  if (more !== undefined) assertMorePuzzles(facts, known, more, fail);
}

function assertMoveNamesAndRecord(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const { firstSideVictory, firstSideVictoryLabels } = game.fixtures;
  if (firstSideVictoryLabels.length !== firstSideVictory.length)
    fail('name every move of the first-side victory');
  const offered = offeredCapabilities(game.shared.turnGame);
  const recorded =
    offered.includes('matchmaking') && offered.includes('history');
  if (recorded !== (game.readRecord !== undefined))
    fail(
      recorded
        ? 'a game whose matched games offer a game record reads it back'
        : 'only a game whose matched games offer a game record reads one'
    );
}

function assertCannotWinLine(
  game: TurnHarnessGame,
  line: readonly string[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  if ((line.length - 1) % gameSides(rules).length !== 0)
    fail(
      'the line where the second side cannot win must end with the first side'
    );
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const action of line) {
    const played = rules.play(position, action, history, actions);
    if (played === null || played.winner !== null)
      return fail(
        `the line where the second side cannot win stops at ${action}`
      );
    position = played.position;
    history = played.history;
    actions.push(action);
  }
  for (const ply of [line.length - 1, line.length]) {
    const at = rules.replay(line, ply);
    if (rules.canWin(at, 'black') || !rules.canWin(at, 'white'))
      fail(
        `after ${String(ply)} moves the second side can win, or the first cannot`
      );
  }
}

function assertVictoryLine(
  game: TurnHarnessGame,
  line: readonly string[],
  winners: readonly GameSide[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  const sides = gameSides(game.shared.turnGame.rules);
  if (sides.length !== 4) fail('shared victories are named for four seats');
  let position = rules.initial();
  let history = '';
  let mover: GameSide = present(sides[0], 'the first side');
  const actions: string[] = [];
  for (const [index, action] of line.entries()) {
    const played = rules.play(position, action, history, actions);
    const last = index === line.length - 1;
    if (played === null || (played.winner !== null) !== last)
      return fail(
        `the known victory of ${winners.join(' and ')} stops at ${action}`
      );
    if (played.winner !== null) {
      if (mover !== sides[3])
        fail(
          `the known victory of ${winners.join(' and ')} is not won on the fourth side's move`
        );
      const won = winningSides(played.winner, sides);
      if (won.join() !== winners.join())
        fail(
          `the known victory of ${winners.join(' and ')} goes to ${won.join(' and ')}`
        );
    }
    position = played.position;
    history = played.history;
    mover = played.turn;
    actions.push(action);
  }
}

function assertDrawingLine(
  game: TurnHarnessGame,
  line: readonly string[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const [index, action] of line.entries()) {
    const played = rules.play(position, action, history, actions);
    const last = index === line.length - 1;
    if (played === null || played.winner !== (last ? 'draw' : null))
      return fail(
        `the line its rules draw ${last ? 'does not draw' : 'stops'} at ${action}`
      );
    position = played.position;
    history = played.history;
    actions.push(action);
  }
}
