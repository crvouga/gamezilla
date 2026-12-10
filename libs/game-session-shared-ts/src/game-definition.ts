import { CONTENT_TRAILS } from '@libs/game-puzzle-shared-ts/content-trail-selection';
import { PUZZLE_SESSIONS } from '@libs/game-puzzle-shared-ts/puzzle-sessions';
import type {
  GameDefinition,
  GameOwnRoom,
  SharedGameModule,
} from '@libs/spaces-shared-ts/game';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type {
  ContinuousAutomation,
  GameAutomation,
  TurnAutomation,
} from '@pkgs/turn-game-shared-ts/game-automation';
import type {
  GamePositionRules,
  GameRules,
  RegisteredGame,
  RegisteredTurnGame,
  TurnGameCapabilities,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  createTurnGames,
  isTurnRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import {
  assertPuzzleContentRegistration,
  type PuzzleContent,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { assertGameId } from './assert-game-id';
import { withGameSessions } from './game-session-definition';
import {
  DefinedPuzzleGame,
  type PuzzleOnlyGame,
} from './puzzle-game-definition';
import { simulationMatchRoom } from './simulation-match-definition';
import { withSimulationGameSessions } from './simulation-room-definition';
import { assertTurnGameCapabilities } from './turn-game-capabilities';

const GAME_SESSIONS: SharedGameModule = {
  id: 'game-session',
  bind: (rules) =>
    withSimulationGameSessions(
      withGameSessions(
        {
          id: 'game-session',
          commandRouters: [],
          eventRouters: [],
          recoverEffects: () => [],
          matchRooms: [simulationMatchRoom(rules)],
        },
        rules
      ),
      rules
    ),
};

type GameParts<C extends TurnGameCapabilities> = Pick<
  RegisteredGame,
  'unprefixedNamespace'
> & {
  readonly rules: GamePositionRules;
  readonly capabilities: C;
  readonly own?: GameOwnRoom;
  readonly simulation?: RegisteredSimulation;
  readonly continuousAutomation?: Omit<
    ContinuousAutomation<Driver>,
    'parseInput'
  >;
  readonly puzzleContent?: PuzzleContent;
};

export type TurnGame<C extends TurnGameCapabilities = TurnGameCapabilities> =
  GameParts<C> & {
    readonly rules: GameRules;
    readonly turnAutomation: Omit<TurnAutomation<Driver>, 'rules'>;
  };
export type SimulationGame<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = GameParts<C> & {
  readonly simulation: RegisteredSimulation;
  readonly turnAutomation?: never;
};
export type Game<C extends TurnGameCapabilities = TurnGameCapabilities> =
  | TurnGame<C>
  | SimulationGame<C>;

class DefinedGame<C extends TurnGameCapabilities = TurnGameCapabilities>
  implements GameDefinition
{
  readonly #defined = true;
  readonly id: string;
  readonly capabilities: C;
  readonly registration: RegisteredGame;
  declare readonly turnGame?: RegisteredTurnGame;
  declare readonly automation?: GameAutomation<Driver>;
  declare readonly puzzleContent?: PuzzleContent;
  readonly sharedModules: readonly SharedGameModule[];
  readonly commandRouters: GameOwnRoom['commandRouters'];
  readonly eventRouters: GameOwnRoom['eventRouters'];
  declare readonly initialState?: () => RoomState;
  readonly recoverEffects = () => [];

  constructor(game: Game<C>, registration: RegisteredGame) {
    this.id = game.rules.id;
    this.capabilities = game.capabilities;
    this.registration = registration;
    if (isTurnRules(game.rules)) {
      this.turnGame = { ...registration, rules: game.rules };
    }
    if (game.puzzleContent !== undefined)
      this.puzzleContent = game.puzzleContent;
    const automation = automationFor(game);
    if (automation !== undefined) this.automation = automation;
    this.sharedModules = [
      GAME_SESSIONS,
      ...(game.capabilities.puzzles === undefined ? [] : [PUZZLE_SESSIONS]),
      ...(game.puzzleContent === undefined ? [] : [CONTENT_TRAILS]),
    ];
    this.commandRouters = game.own?.commandRouters ?? [];
    this.eventRouters = game.own?.eventRouters ?? [];
    if (game.own?.initialState !== undefined)
      this.initialState = game.own.initialState;
  }

  static made(value: unknown): value is DefinedGame {
    return typeof value === 'object' && value !== null && #defined in value;
  }
}

export type GameRegistration<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = DefinedGame<C>;
export type PuzzleGameDefinition = DefinedPuzzleGame;
export type AnyGameRegistration = GameRegistration | PuzzleGameDefinition;
export type TurnGameDefinition<
  C extends TurnGameCapabilities = TurnGameCapabilities,
> = DefinedGame<C> & {
  readonly turnGame: RegisteredTurnGame;
  readonly automation: GameAutomation<Driver> & {
    readonly turns: TurnAutomation<Driver>;
  };
};

function assertSimulation(
  id: string,
  rules: GamePositionRules,
  simulation: RegisteredSimulation
): void {
  const state = simulation.initialize('registration');
  const encoded = simulation.codec.encode(state);
  if (!rules.recognizes(encoded) || simulation.codec.decode(encoded) === null)
    throw new Error(
      `${id}: simulation initialization must produce a recognized, serializable position`
    );
}

function turnAutomationFor<C extends TurnGameCapabilities>(game: Game<C>) {
  if (!isTurnRules(game.rules) || game.turnAutomation === undefined)
    return undefined;
  return { rules: game.rules, ...game.turnAutomation };
}

function continuousAutomationFor<C extends TurnGameCapabilities>(
  game: Game<C>
) {
  if (game.continuousAutomation === undefined) return undefined;
  return {
    ...game.continuousAutomation,
    parseInput: present(game.simulation, 'game.simulation').parseInput,
  };
}

function automationFor<C extends TurnGameCapabilities>(
  game: Game<C>
): GameAutomation<Driver> | undefined {
  const turns = turnAutomationFor(game);
  const continuous = continuousAutomationFor(game);
  if (turns === undefined && continuous === undefined) return undefined;
  return {
    rules: game.rules,
    ...(turns === undefined ? {} : { turns }),
    ...(continuous === undefined ? {} : { continuous }),
  };
}

function assertContinuousAutomation<C extends TurnGameCapabilities>(
  id: string,
  game: Game<C>
): void {
  if (game.continuousAutomation === undefined) return;
  if (
    game.simulation === undefined ||
    !Number.isFinite(game.continuousAutomation.intervalMs) ||
    game.continuousAutomation.intervalMs <= 0
  )
    throw new Error(
      `${id}: continuous automation requires a simulation and a positive interval`
    );
}

function assertSetupAutomation<C extends TurnGameCapabilities>(
  id: string,
  game: Game<C>
): void {
  const setups = game.rules.setup !== undefined;
  if (setups === (game.turnAutomation?.arrange !== undefined)) return;
  throw new Error(
    setups
      ? `${id}: its sides prepare private setups (rules.setup) — give its turnAutomation.arrange(ui, board, setup), the gesture that enters a setup on its setup board`
      : `${id}: turnAutomation.arrange is only for a game with private setups (rules.setup)`
  );
}

function assertParts<C extends TurnGameCapabilities>(game: Game<C>): void {
  const id = game.rules.id;
  assertGameId(id);
  if (game.puzzleContent !== undefined)
    assertPuzzleContentRegistration(id, game.puzzleContent);
  assertTurnGameCapabilities(id, game.capabilities, game.simulation);
  if (!isTurnRules(game.rules) && game.simulation === undefined)
    throw new Error(`${id}: supply turn rules or a simulation capability`);
  if (isTurnRules(game.rules) && game.turnAutomation === undefined)
    throw new Error(`${id}: turn rules require board automation`);
  assertContinuousAutomation(id, game);
  assertSetupAutomation(id, game);
  if (game.simulation !== undefined)
    assertSimulation(id, game.rules, game.simulation);
}

export function defineGame(game: PuzzleOnlyGame): PuzzleGameDefinition;
export function defineGame<C extends TurnGameCapabilities>(
  game: TurnGame<C> & { readonly puzzleContent: PuzzleContent }
): TurnGameDefinition<C> & { readonly puzzleContent: PuzzleContent };
export function defineGame<C extends TurnGameCapabilities>(
  game: TurnGame<C> & { readonly puzzleContent?: never }
): TurnGameDefinition<C> & { readonly puzzleContent?: never };
export function defineGame<C extends TurnGameCapabilities>(
  game: TurnGame<C>
): TurnGameDefinition<C>;
export function defineGame<C extends TurnGameCapabilities>(
  game: SimulationGame<C>
): GameRegistration<C>;
export function defineGame<C extends TurnGameCapabilities>(
  game: Game<C>
): GameRegistration<C>;
export function defineGame<C extends TurnGameCapabilities>(
  game: Game<C> | PuzzleOnlyGame
): GameRegistration<C> | PuzzleGameDefinition {
  if (game.rules === undefined) {
    assertGameId(game.id);
    assertPuzzleContentRegistration(game.id, game.puzzleContent);
    return new DefinedPuzzleGame(game);
  }
  assertParts(game);
  const registration: RegisteredGame = {
    rules: game.rules,
    capabilities: game.capabilities,
    ...(game.simulation === undefined ? {} : { simulation: game.simulation }),
    ...(game.unprefixedNamespace === true
      ? { unprefixedNamespace: true as const }
      : {}),
  };
  createTurnGames([registration]);
  return new DefinedGame(game, registration);
}

export function isGameRegistration(value: unknown): value is GameRegistration {
  return DefinedGame.made(value);
}

export function assertGameDefinitions(
  registry: string,
  definitions: readonly unknown[]
): void {
  for (const [index, definition] of definitions.entries()) {
    if (DefinedGame.made(definition) || DefinedPuzzleGame.made(definition))
      continue;
    const id =
      typeof definition === 'object' &&
      definition !== null &&
      'id' in definition
        ? String(definition.id)
        : '?';
    throw new Error(
      `${registry}[${String(index)}] (${id}) was not made by defineGame — register the game's defineGame(...) value itself, never a copy or a hand-built definition`
    );
  }
}
