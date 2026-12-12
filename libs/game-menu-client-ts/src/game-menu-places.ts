import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';

export type GameMenuStage = 'open';

export type GameMenuPlace =
  | { readonly screen: 'home' }
  | { readonly screen: 'study' }
  | { readonly screen: 'how-to-play' }
  | { readonly screen: 'lesson'; readonly id: string };

const MENU: GameMenuPlace = { screen: 'home' };

function isGameMenuPlace(value: unknown): value is GameMenuPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  if (value.screen === 'lesson')
    return 'id' in value && typeof value.id === 'string';
  return (
    value.screen === 'study' ||
    value.screen === 'home' ||
    value.screen === 'how-to-play'
  );
}

export const GAME_MENU_PLACES = defineScreenPlaces<
  GameMenuStage,
  GameMenuPlace
>({
  home: { open: MENU },
  screens: { open: ['home', 'how-to-play', 'lesson', 'study'] },
  parent: (place) =>
    place.screen === 'lesson'
      ? { screen: 'how-to-play' }
      : place.screen === 'study' || place.screen === 'how-to-play'
        ? MENU
        : null,
  isPlace: isGameMenuPlace,
});
