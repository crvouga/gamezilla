import type { Recipe } from './kit';
import { INTERFACE_RECIPES } from './recipes-interface';
import { MESSAGE_RECIPES } from './recipes-message';
import { PLAY_RECIPES } from './recipes-play';
import { TABLE_RECIPES } from './recipes-table';

export const SYNTH_RECIPES: readonly Recipe[] = [
  ...INTERFACE_RECIPES,
  ...MESSAGE_RECIPES,
  ...PLAY_RECIPES,
  ...TABLE_RECIPES,
];

export function assetPathFor(id: string): string {
  const [category, name] = id.split('.');
  const fileName = (name ?? '').replace(
    /[A-Z]/g,
    (letter) => `-${letter.toLowerCase()}`
  );
  return `${category ?? ''}/${fileName}.mp3`;
}
