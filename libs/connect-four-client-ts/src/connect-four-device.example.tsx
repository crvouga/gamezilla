import {
  GamePreferencesDevice,
  type SavedPreference,
} from '@libs/game-menu-client-ts/game-preferences-device';
import type { JSX } from '@solidjs/web';
import {
  animateDrops,
  confirmDrop,
  markLastDisc,
} from './connect-four-preferences';

const TOGGLES = { confirmDrop, markLastDisc, animateDrops };
const NAMES = ['confirmDrop', 'markLastDisc', 'animateDrops'] as const;

export type SavedPreferences = Partial<Record<(typeof NAMES)[number], boolean>>;

export function OnDevice(props: {
  saved: SavedPreferences;
  children: JSX.Element;
}): JSX.Element {
  const saved = (): SavedPreference[] =>
    NAMES.flatMap((name): SavedPreference[] => {
      const value = props.saved[name];
      return value === undefined ? [] : [[TOGGLES[name], value]];
    });
  return (
    <GamePreferencesDevice saved={saved()}>
      {props.children}
    </GamePreferencesDevice>
  );
}
