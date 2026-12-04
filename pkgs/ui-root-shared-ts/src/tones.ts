import { isColorTokenName } from './color-palette';
import type { ColorTokenName } from './colors-types';
import { readAliasTargets, tokenNames } from './design-tokens';
import { tone } from './design-tokens.json';
import { recordOf } from './record-of';

function colorTokenNameOf(name: string): ColorTokenName {
  if (!isColorTokenName(name)) {
    throw new Error(`tone target ${name} is not a color token`);
  }
  return name;
}

function toneColors<G extends object>(group: G) {
  const targets = readAliasTargets(group);
  return recordOf(tokenNames(group), (name) => colorTokenNameOf(targets[name]));
}

export const textToneColor = toneColors(tone.text);

export const surfaceToneColor = toneColors(tone.surface);
