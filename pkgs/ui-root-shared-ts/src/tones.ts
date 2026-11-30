import type { ColorTokenName } from './colors-types';
import { readAliasTargets } from './design-tokens';
import { tone } from './design-tokens.json';

type Roles<G> = { readonly [K in keyof G]: ColorTokenName };

function roles<G extends Readonly<Record<string, string>>>(group: G): Roles<G> {
  return group as Roles<G>;
}

export const textToneColor = roles(readAliasTargets(tone.text));

export const surfaceToneColor = roles(readAliasTargets(tone.surface));
