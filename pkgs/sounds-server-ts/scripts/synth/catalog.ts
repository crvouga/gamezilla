import type { Recipe } from './kit';
import { TABLE_RECIPES } from './recipes-table';

export const SYNTH_RECIPES: readonly Recipe[] = [...TABLE_RECIPES];

export function assetPathFor(id: string): string {
  const [category, name] = id.split('.');
  const fileName = (name ?? '').replace(
    /[A-Z]/g,
    (letter) => `-${letter.toLowerCase()}`
  );
  return `${category ?? ''}/${fileName}.mp3`;
}
