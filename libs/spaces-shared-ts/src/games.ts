import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import type { HandleResult, RoomState } from '@pkgs/room-root-shared-ts/types';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';

import {
  CLASSROOM_SCREEN,
  ClassroomBoard,
  ClassroomHost,
  ClassroomOpened,
} from './classroom';
import type { GameCommandContext, GameDefinition } from './game';

export type SelectedGameId = string | null;

function readSelectedGameId(value: unknown): SelectedGameId {
  if (value === null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export const GAME_HOME_SCREEN = 'choices';

const SCREEN_KEY = /^[a-z][a-z0-9-]{0,63}$/;

function isGameScreenKey(value: unknown): value is string {
  return typeof value === 'string' && SCREEN_KEY.test(value);
}

function readGameScreen(value: unknown): string {
  return isGameScreenKey(value) ? value : GAME_HOME_SCREEN;
}

const gamesRoomNs = createAttrNamespace('games');

export const GamesRoomAttr = {
  selected: gamesRoomNs.textOrNull('selected', readSelectedGameId),
  screen: gamesRoomNs.text('screen', readGameScreen),
} as const;

function validateSelectGamePayload(
  payload: unknown
): payload is { game: SelectedGameId } {
  if (!isPlainRecord(payload)) return false;
  if (!('game' in payload)) return false;
  const game = payload['game'];
  return game === null || (typeof game === 'string' && game.trim().length > 0);
}

function validateShowGameScreenPayload(
  payload: unknown
): payload is { screen: string } {
  return isPlainRecord(payload) && isGameScreenKey(payload['screen']);
}

export const gamesCmdNs = createMessageNamespace('games-cmd');
export const SelectGame = gamesCmdNs('select-game', validateSelectGamePayload);
export const ShowGameScreen = gamesCmdNs(
  'show-screen',
  validateShowGameScreenPayload
);

export const gamesEvtNs = createMessageNamespace('games-evt');
export const GameSelected = gamesEvtNs('selected', validateSelectGamePayload);
export const GameScreenShown = gamesEvtNs(
  'screen-shown',
  validateShowGameScreenPayload
);

export const SPACE_HELD_REASON = 'the space stays on the game under way';

export function heldGameScreen(
  modules: readonly GameDefinition[],
  state: RoomState
): string | null {
  for (const module of modules) {
    const screen = module.holdsSpace?.(state) ?? null;
    if (screen !== null) return screen;
  }
  return null;
}

function refuseHeld(): HandleResult {
  return {
    ok: false,
    error: { type: ROOM_ERROR_TYPE.conflict, reason: SPACE_HELD_REASON },
  };
}

function staysOnFamilyScreen(
  families: ReadonlyMap<string, string>,
  state: RoomState,
  game: SelectedGameId
): boolean {
  const previous = GamesRoomAttr.selected.from(state);
  return (
    GamesRoomAttr.screen.from(state) !== CLASSROOM_SCREEN &&
    previous !== null &&
    game !== null &&
    previous !== game &&
    families.get(game) === families.get(previous)
  );
}

function selectRegisteredGame(
  families: ReadonlyMap<string, string>,
  modules: readonly GameDefinition[],
  state: RoomState,
  game: SelectedGameId
): HandleResult {
  if (
    heldGameScreen(modules, state) !== null &&
    game !== GamesRoomAttr.selected.from(state)
  )
    return refuseHeld();
  if (game !== null && !families.has(game))
    return { ok: true, events: [GameSelected({ game: null })] };
  const selected = GameSelected({ game });
  const events = staysOnFamilyScreen(families, state, game)
    ? [selected, GameScreenShown({ screen: GamesRoomAttr.screen.from(state) })]
    : [selected];
  return { ok: true, events };
}

function leadGameScreen(
  modules: readonly GameDefinition[],
  state: RoomState,
  ctx: GameCommandContext,
  screen: string
): HandleResult {
  const held = heldGameScreen(modules, state);
  if (held !== null && screen !== held) return refuseHeld();
  const host = ClassroomHost.from(state);
  if (host !== null && host !== ctx.identity)
    return {
      ok: false,
      error: {
        type: ROOM_ERROR_TYPE.conflict,
        reason: 'the host leads the classroom',
      },
    };
  const shown = GameScreenShown({ screen });
  const opening = screen === CLASSROOM_SCREEN;
  return {
    ok: true,
    events: opening
      ? [shown, ClassroomOpened({ host: ctx.identity })]
      : [shown],
  };
}

export function createGamesCommandRouter(
  games: readonly GameDefinition[],
  modules: readonly GameDefinition[] = games
) {
  const families = new Map(
    games.map((g) => [g.id, g.registration?.rules.family ?? g.id])
  );
  return createMessageRouter<RoomState, GameCommandContext, HandleResult>(
    gamesCmdNs
  )
    .on(SelectGame, (state, _identity, cmd) =>
      selectRegisteredGame(families, modules, state, cmd.payload.game)
    )
    .on(ShowGameScreen, (state, ctx, cmd) =>
      leadGameScreen(modules, state, ctx, cmd.payload.screen)
    );
}

export function createGamesEventReducer() {
  return createMessageRouter<RoomState, void, RoomState>(gamesEvtNs)
    .on(GameSelected, (state, _identity, event) => {
      const previous = GamesRoomAttr.selected.from(state);
      const next = event.payload.game;
      let result: RoomState = { ...state, ...GamesRoomAttr.selected(next) };
      if (previous !== null && previous !== next)
        result = {
          ...result,
          ...GamesRoomAttr.screen(GAME_HOME_SCREEN),
          ...ClassroomHost(null),
          ...ClassroomBoard(null),
        };
      return result;
    })
    .on(GameScreenShown, (state, _identity, event) => ({
      ...state,
      ...GamesRoomAttr.screen(event.payload.screen),
      ...ClassroomHost(null),
      ...ClassroomBoard(null),
    }));
}
