import { type ComposedSubs, composeSubs } from '@libs/sub-shared-ts/compose';
import type { LOADED_GAME_PLUGINS } from './game-plugins-loader';

type TurnGames = ComposedSubs['turnGames'];
type PuzzleContentCatalog = ComposedSubs['puzzleContents'];

type LoadedBootGames = Pick<
  typeof LOADED_GAME_PLUGINS,
  'turnGames' | 'puzzleContents'
>;

const EMPTY_COMPOSED = composeSubs([]);
const EMPTY_TURN_GAMES: TurnGames = EMPTY_COMPOSED.turnGames;

const bootPluginsState: {
  loaded: LoadedBootGames | null;
  pending: Promise<LoadedBootGames> | null;
} = {
  loaded: null,
  pending: null,
};

function currentTurnGames(): TurnGames {
  return bootPluginsState.loaded?.turnGames ?? EMPTY_TURN_GAMES;
}

export function registerBootGamePlugins(value: LoadedBootGames): void {
  bootPluginsState.loaded = value;
}

export function loadBootGamePlugins(): Promise<LoadedBootGames> {
  if (bootPluginsState.loaded !== null) {
    return Promise.resolve(bootPluginsState.loaded);
  }
  bootPluginsState.pending ??= import('./game-plugins-loader').then(
    ({ LOADED_GAME_PLUGINS: loaded }) => {
      bootPluginsState.loaded = {
        turnGames: loaded.turnGames,
        puzzleContents: loaded.puzzleContents,
      };
      return bootPluginsState.loaded;
    },
    (error: unknown) => {
      bootPluginsState.pending = null;
      throw error;
    }
  );
  return bootPluginsState.pending;
}

export const BOOT_TURN_GAMES: TurnGames = {
  get games() {
    return currentTurnGames().games;
  },
  turnsForPosition: (position) => currentTurnGames().turnsForPosition(position),
  simulation: (id) => currentTurnGames().simulation(id),
  offers: (id, capability) => currentTurnGames().offers(id, capability),
  capability: (id, capability) => currentTurnGames().capability(id, capability),
  byId: (id) => currentTurnGames().byId(id),
  forPosition: (position) => currentTurnGames().forPosition(position),
  forControl: (control) => currentTurnGames().forControl(control),
};

export const BOOT_PUZZLE_CONTENTS: PuzzleContentCatalog = {
  byId: (id) => bootPluginsState.loaded?.puzzleContents.byId(id),
};
