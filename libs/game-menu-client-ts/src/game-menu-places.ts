import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';

export type GameMenuStage = 'open';

export type GameMenuPlace =
  | { readonly screen: 'home' }
  | { readonly screen: 'how-to-play' };

const MENU: GameMenuPlace = { screen: 'home' };

export const GAME_MENU_PLACES = defineScreenPlaces<
  GameMenuStage,
  GameMenuPlace
>({
  home: { open: MENU },
  screens: { open: ['home', 'how-to-play'] },
  parent: (place) => (place.screen === 'how-to-play' ? MENU : null),
});
