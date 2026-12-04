import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';

export type MultiplayerStage =
  | 'loading'
  | 'unavailable'
  | 'denied'
  | 'idle'
  | 'searching'
  | 'setup'
  | 'playing'
  | 'finished';

export type MultiplayerPlace =
  | {
      readonly screen:
        | 'status'
        | 'home'
        | 'time-control'
        | 'guide'
        | 'searching'
        | 'private-setup'
        | 'stage'
        | 'commands'
        | 'moves'
        | 'result';
    }
  | { readonly screen: 'ratings'; readonly from: 'home' | 'result' };

export type MultiplayerStandingGame = {
  readonly ongoing: boolean;
  readonly awaitingSetups: boolean;
};

export type MultiplayerStanding = {
  readonly denied: boolean;
  readonly loading: boolean;
  readonly game: MultiplayerStandingGame | null;
  readonly searching: boolean;
  readonly mayFind: boolean;
};

export function multiplayerStageOf(
  standing: MultiplayerStanding
): MultiplayerStage {
  if (standing.denied) return 'denied';
  if (standing.game?.ongoing === true)
    return standing.game.awaitingSetups ? 'setup' : 'playing';
  if (standing.searching) return 'searching';
  if (standing.game !== null) return 'finished';
  if (standing.loading) return 'loading';
  return standing.mayFind ? 'idle' : 'unavailable';
}

const PLAIN_SCREENS: readonly string[] = [
  'status',
  'home',
  'time-control',
  'guide',
  'searching',
  'private-setup',
  'stage',
  'commands',
  'moves',
  'result',
];

function isRatingsFrom(value: unknown): boolean {
  return value === 'home' || value === 'result';
}

function isMultiplayerPlace(value: unknown): value is MultiplayerPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  if (screen === 'ratings') return 'from' in value && isRatingsFrom(value.from);
  return typeof screen === 'string' && PLAIN_SCREENS.includes(screen);
}

function parentOf(place: MultiplayerPlace): MultiplayerPlace | null {
  if (place.screen === 'ratings') return { screen: place.from };
  if (place.screen === 'time-control' || place.screen === 'guide')
    return { screen: 'home' };
  if (place.screen === 'commands' || place.screen === 'moves')
    return { screen: 'stage' };
  return null;
}

export const MULTIPLAYER_PLACES = defineScreenPlaces<
  MultiplayerStage,
  MultiplayerPlace
>({
  home: {
    loading: { screen: 'status' },
    unavailable: { screen: 'status' },
    denied: { screen: 'status' },
    idle: { screen: 'home' },
    searching: { screen: 'searching' },
    setup: { screen: 'private-setup' },
    playing: { screen: 'stage' },
    finished: { screen: 'result' },
  },
  screens: {
    loading: ['status'],
    unavailable: ['status'],
    denied: ['status'],
    idle: ['home', 'time-control', 'ratings', 'guide'],
    searching: ['searching'],
    setup: ['private-setup', 'commands'],
    playing: ['stage', 'commands', 'moves'],
    finished: ['result', 'moves', 'ratings', 'home', 'time-control', 'guide'],
  },
  parent: parentOf,
  isPlace: isMultiplayerPlace,
});

export function multiplayerPlaceKept(
  from: { readonly stage: MultiplayerStage; readonly place: MultiplayerPlace },
  to: MultiplayerStage
): MultiplayerPlace | null {
  return from.stage === 'playing' &&
    to === 'finished' &&
    from.place.screen === 'moves'
    ? from.place
    : null;
}
