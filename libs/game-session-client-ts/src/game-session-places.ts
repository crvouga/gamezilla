import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { FramePhase } from './game-frame-view-types';

export type GameSessionPlace =
  | {
      readonly screen:
        | 'home'
        | 'setup'
        | 'options'
        | 'clock'
        | 'private-setup'
        | 'stage'
        | 'commands'
        | 'moves'
        | 'result';
    }
  | { readonly screen: 'seat' | 'invite'; readonly side: GameSide };

export type GameSessionScreenName = GameSessionPlace['screen'];

const PLAIN_SCREENS: readonly string[] = [
  'home',
  'setup',
  'options',
  'clock',
  'private-setup',
  'stage',
  'commands',
  'moves',
  'result',
];

function isGameSide(value: unknown): value is GameSide {
  return GAME_SIDES.some((side) => side === value);
}

function isGameSessionPlace(value: unknown): value is GameSessionPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  if (screen === 'seat' || screen === 'invite')
    return 'side' in value && isGameSide(value.side);
  return typeof screen === 'string' && PLAIN_SCREENS.includes(screen);
}

export const GAME_SESSION_PLACES = defineScreenPlaces<
  FramePhase,
  GameSessionPlace
>({
  home: {
    none: { screen: 'home' },
    configuring: { screen: 'setup' },
    active: { screen: 'stage' },
    completed: { screen: 'result' },
    cancelled: { screen: 'result' },
  },
  screens: {
    none: ['home'],
    configuring: [
      'setup',
      'seat',
      'invite',
      'options',
      'clock',
      'private-setup',
    ],
    active: ['stage', 'commands', 'moves'],
    completed: ['result', 'moves', 'home'],
    cancelled: ['result', 'moves', 'home'],
  },
  parent: (place) =>
    place.screen === 'invite' ? { screen: 'seat', side: place.side } : null,
  isPlace: isGameSessionPlace,
});
