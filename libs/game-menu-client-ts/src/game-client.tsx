import type { GamePuzzlesClient } from '@libs/game-puzzle-client-ts/puzzle-client';
import type { PuzzleContentClient } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import type {
  AnyGameRegistration,
  GameRegistration,
} from '@libs/game-session-shared-ts/game-definition';
import { assertGameDefinitions } from '@libs/game-session-shared-ts/game-definition';
import type { GameLesson } from '@libs/how-to-play-client-ts/lesson';
import type {
  GameClientAction,
  GameClientDefinition,
  GameClientMode,
  GameQuickActionKind,
} from '@libs/spaces-shared-ts/game';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import { assertGameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import { gameFamily, gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import {
  assertQuickActions,
  buildGameClientActions,
} from './game-client-actions';
import { assertContentFrame, assertFrame } from './game-frame-contract';
import { assertGameSettings, type GameSettings } from './game-settings';

const GameMenu = deferredComponent(() => import('./game-menu'), 'GameMenu');
const PuzzleSessionEffects = deferredComponent(
  () => import('@libs/game-puzzle-client-ts/puzzle-frame'),
  'PuzzleSessionEffects'
);

export type GameClientPresentation = Omit<GamePresentation<JSX.Element>, 'id'>;

export type GameClientPuzzles<C> = 'puzzles' extends keyof C
  ? undefined extends C['puzzles' & keyof C]
    ? { readonly puzzles?: GamePuzzlesClient }
    : { readonly puzzles: GamePuzzlesClient }
  : { readonly puzzles?: never };

export type GameClientContent<G extends AnyGameRegistration> =
  NonNullable<G['puzzleContent']> extends never
    ? { readonly puzzleContent?: never }
    : undefined extends G['puzzleContent']
      ? { readonly puzzleContent?: PuzzleContentClient }
      : { readonly puzzleContent: PuzzleContentClient };

export type GameClient<G extends AnyGameRegistration = AnyGameRegistration> =
  G extends AnyGameRegistration
    ? GameClientParts & { readonly shared: G } & (G extends GameRegistration<
          infer C
        >
          ? {
              readonly presentation: GameClientPresentation;
            } & GameClientPuzzles<C>
          : { readonly presentation?: never; readonly puzzles?: never }) &
        GameClientContent<G>
    : never;

type GameClientParts = {
  readonly title: string;
  readonly caption: string;
  readonly tile: GameTileMotif;
  readonly subtitle: () => JSX.Element;
  readonly loadBoardAssets?: () => Promise<unknown>;
  readonly lesson?: GameLesson;
  readonly cooperative?: (props: {
    identity: string;
    onBack: () => void;
  }) => JSX.Element;
  readonly settings?: GameSettings;
  readonly mode?: GameClientMode;
  readonly quickActions?: readonly GameQuickActionKind[];
};

function createBoardAssetWarmer(
  loadBoardAssets: (() => Promise<unknown>) | undefined
): (() => Promise<void>) | undefined {
  if (loadBoardAssets === undefined) return undefined;
  let ready = false;
  let warming: Promise<void> | undefined;
  return () => {
    if (ready) return Promise.resolve();
    warming ??= loadBoardAssets().then(
      () => {
        ready = true;
        warming = undefined;
      },
      () => {
        warming = undefined;
      }
    );
    return warming;
  };
}

class DefinedGameClient implements GameClientDefinition {
  readonly #defined = true;
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly players: number;
  readonly bots: boolean;
  readonly motif: GameTileMotif;
  readonly actions: readonly GameClientAction[];
  declare readonly family?: string;
  declare readonly mode?: GameClientMode;
  declare readonly presentation?: GamePresentation<JSX.Element>;
  declare readonly puzzleContent?: PuzzleContentClient;
  readonly lesson: GameLesson | undefined;
  readonly MainMenu: GameClientDefinition['MainMenu'];
  declare readonly puzzles?: GamePuzzlesClient;
  declare readonly SessionEffects?: () => JSX.Element;

  constructor(game: GameClient) {
    const id = game.shared.id;
    this.id = id;
    this.lesson = game.lesson;
    this.title = game.title;
    this.caption = game.caption;
    this.motif = game.tile;
    this.actions = buildGameClientActions(game);
    this.bots =
      'capabilities' in game.shared &&
      game.shared.capabilities['vs-bot'] !== undefined;
    const rules = game.shared.registration?.rules;
    this.players = rules === undefined ? 1 : gameSides(rules).length;
    if (rules !== undefined) this.family = gameFamily(rules);
    if (game.mode !== undefined) this.mode = game.mode;
    if (game.presentation !== undefined)
      this.presentation = { ...game.presentation, id };
    if (game.puzzleContent !== undefined)
      this.puzzleContent = game.puzzleContent;
    const warmBoardAssets = createBoardAssetWarmer(game.loadBoardAssets);
    const Menu =
      warmBoardAssets === undefined
        ? GameMenu
        : deferredComponent(async () => {
            await Promise.all([GameMenu.preload(), warmBoardAssets()]);
            return { GameMenu };
          }, 'GameMenu');
    this.MainMenu = (props) => {
      if (warmBoardAssets !== undefined) void warmBoardAssets();
      return <Menu game={game} onBackToGames={props.onBackToGames} />;
    };
    const puzzles = game.puzzles;
    if (puzzles !== undefined) {
      this.puzzles = puzzles;
      this.SessionEffects = () => (
        <PuzzleSessionEffects gameId={id} puzzles={puzzles} />
      );
    }
  }

  static made(value: unknown): value is DefinedGameClient {
    return typeof value === 'object' && value !== null && #defined in value;
  }
}

export type GameClientRegistration<
  G extends AnyGameRegistration = AnyGameRegistration,
> = DefinedGameClient &
  GameClientContent<G> &
  (G extends GameRegistration
    ? { readonly presentation: GamePresentation<JSX.Element> }
    : unknown);

function assertPuzzlesPart(game: GameClient): void {
  assertPuzzleOffer(game);
  assertPuzzleCatalogue(game);
}

function assertPuzzleOffer(game: GameClient): void {
  const id = game.shared.id;
  const offered = game.shared.registration?.capabilities.puzzles !== undefined;
  if (offered && game.puzzles === undefined)
    throw new Error(
      `${id}: the game offers puzzles (capabilities.puzzles) but its client has no puzzles part — give defineGameClient puzzles: { Board, … }`
    );
  if (!offered && game.puzzles !== undefined)
    throw new Error(
      `${id}: the client has a puzzles part but the game offers no puzzles — add capabilities.puzzles to its defineGame, or leave the part out`
    );
  if (game.puzzles !== undefined && typeof game.puzzles.Board !== 'function')
    throw new Error(
      `${id}: puzzles.Board is missing — the platform's puzzle screens show the game's own board`
    );
}

function assertPuzzleCatalogue(game: GameClient): void {
  const id = game.shared.id;
  const source =
    game.shared.registration?.capabilities.puzzles?.source !== undefined;
  const copy = game.puzzles?.catalogue !== undefined;
  if (source && !copy)
    throw new Error(
      `${id}: the game loads its catalogue from a file (puzzles.source) but its client has no puzzles.catalogue — name the file for the loader`
    );
  if (!source && copy)
    throw new Error(
      `${id}: the client has puzzles.catalogue but the game loads no catalogue file — add puzzles.source to its defineGame, or leave the copy out`
    );
}

function assertSetupBoard(game: GameClient): void {
  const id = game.shared.id;
  const setups = game.shared.registration?.rules.setup !== undefined;
  const board = game.presentation?.SetupBoard;
  if (setups && typeof board !== 'function')
    throw new Error(
      `${id}: its sides prepare private setups (rules.setup) but its presentation has no SetupBoard — the shared screens show the game's own setup board`
    );
  if (!setups && board !== undefined)
    throw new Error(
      `${id}: the presentation has a SetupBoard but its rules have no private setup — add rules.setup, or leave the board out`
    );
}

function assertFrames(game: GameClient): void {
  const rules = game.shared.registration?.rules;
  if (rules !== undefined && game.presentation !== undefined)
    assertFrame(game.shared.id, rules, game.presentation.frame);
  if (game.puzzleContent !== undefined)
    assertContentFrame(game.shared.id, game.puzzleContent);
}

function assertCues(game: GameClient): void {
  for (const part of [game.presentation, game.puzzleContent])
    if (part !== undefined) assertGameCues(game.shared.id, part.cues);
}

export function defineGameClient<G extends AnyGameRegistration>(
  game: GameClient<G> & { readonly shared: G }
): GameClientRegistration<G>;
export function defineGameClient<G extends AnyGameRegistration>(
  game: GameClient<G> & { readonly shared: G }
): DefinedGameClient {
  assertGameDefinitions('defineGameClient.shared', [game.shared]);
  assertContentPart(game);
  assertPuzzlesPart(game);
  assertSetupBoard(game);
  assertFrames(game);
  assertCues(game);
  assertQuickActions(game);
  if (
    game.shared.registration?.capabilities.matchmaking?.clockChoices === true &&
    typeof game.presentation?.timeoutDrawDescription !== 'function'
  )
    throw new Error(
      `${game.shared.id}: clock choices need presentation.timeoutDrawDescription`
    );
  assertNoOwnScreens(game);
  if (game.settings !== undefined)
    assertGameSettings(game.shared.id, game.settings);
  return new DefinedGameClient(game);
}

const OWN_SCREEN_PARTS = ['choices', 'screens', 'Frame', 'SessionEffects'];

function assertNoOwnScreens(game: GameClient): void {
  for (const part of OWN_SCREEN_PARTS)
    if (part in game)
      throw new Error(
        `${game.shared.id}: ${part} is not part of defineGameClient — every game is shown through the platform's template screens; declare settings rows or a capability instead`
      );
}

function assertContentPart(game: GameClient): void {
  const content = game.puzzleContent;
  if (game.shared.puzzleContent === undefined && content !== undefined)
    throw new Error(
      `${game.shared.id}: the client offers puzzle rendering but the game offers no puzzle content`
    );
  if (
    game.shared.puzzleContent !== undefined &&
    typeof content?.Player !== 'function'
  )
    throw new Error(
      `${game.shared.id}: puzzleContent.Player is required for its puzzle rules`
    );
  if (
    content?.authoring !== undefined &&
    (typeof content.authoring.Editor !== 'function' ||
      typeof content.authoring.initialDefinition !== 'function')
  )
    throw new Error(
      `${game.shared.id}: puzzle authoring requires its Editor and initialDefinition`
    );
  if (content?.Preview !== undefined && typeof content.Preview !== 'function')
    throw new Error(
      `${game.shared.id}: puzzleContent.Preview must be a component`
    );
}

export function assertGameClientDefinitions(
  registry: string,
  clients: readonly unknown[]
): void {
  const made: DefinedGameClient[] = [];
  for (const [index, client] of clients.entries()) {
    if (DefinedGameClient.made(client)) {
      made.push(client);
      continue;
    }
    const id =
      typeof client === 'object' && client !== null && 'id' in client
        ? String(client.id)
        : '?';
    throw new Error(
      `${registry}[${String(index)}] (${id}) was not made by defineGameClient — register the game's defineGameClient(...) value itself, never a copy or a hand-built client`
    );
  }
  assertModesOfferedOnce(registry, made);
}

function assertModesOfferedOnce(
  registry: string,
  clients: readonly DefinedGameClient[]
): void {
  const families = Map.groupBy(clients, (client) => client.family ?? client.id);
  for (const [family, modes] of families) {
    if (modes.length === 1) continue;
    const named = modes.flatMap((mode) =>
      mode.mode === undefined ? [] : [mode.mode]
    );
    if (named.length !== modes.length)
      throw new Error(
        `${registry}: ${family} has ${String(modes.length)} modes, so each needs mode: { game, name } — a game is offered once and its mode chosen among its choices`
      );
    if (new Set(named.map((mode) => mode.game)).size !== 1)
      throw new Error(
        `${registry}: the modes of ${family} name the game differently`
      );
    if (new Set(named.map((mode) => mode.name)).size !== named.length)
      throw new Error(`${registry}: two modes of ${family} share a name`);
    const stray = modes.find(
      (mode) => mode.id !== family && !mode.id.startsWith(`${family}-`)
    );
    if (stray !== undefined)
      throw new Error(
        `${registry}: ${stray.id} is a mode of ${family}, so its id starts ${family}- — a mode is found under its game's tile by its id`
      );
    if (!modes.some((mode) => mode.id === family))
      throw new Error(
        `${registry}: no mode of ${family} has the id ${family} — the game's one tile opens that mode`
      );
  }
}
