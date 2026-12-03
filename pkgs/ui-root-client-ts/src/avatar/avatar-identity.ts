import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';

export type AvatarTone = {
  readonly plate: ColorTokenName;
  readonly ink: ColorTokenName;
  readonly ring: ColorTokenName;
};

export const AVATAR_TONES = [
  { plate: 'surfaceMuted', ink: 'text', ring: 'outline' },
  { plate: 'infoSurface', ink: 'info', ring: 'info' },
  { plate: 'successSurface', ink: 'success', ring: 'success' },
  { plate: 'warningSurface', ink: 'warning', ring: 'warning' },
] as const satisfies readonly AvatarTone[];

export const YOUR_AVATAR_TONE = {
  plate: 'tintSubtle',
  ink: 'onPrimarySoft',
  ring: 'tint',
} as const satisfies AvatarTone;

function hashKey(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

export function avatarTone(key: string): (typeof AVATAR_TONES)[number] {
  const tone = AVATAR_TONES[hashKey(key) % AVATAR_TONES.length];
  return tone ?? AVATAR_TONES[0];
}

const WORD_SEPARATOR = /[\s_.\-@]+/u;
const STARTS_WITH_LETTER = /^\p{L}/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

function firstCharacter(word: string): string {
  return Array.from(word)[0] ?? '';
}

export function avatarInitials(name: string): string {
  const words = name
    .trim()
    .split(WORD_SEPARATOR)
    .filter((word) => STARTS_WITH_LETTER.test(word));
  const [first, second] = words;
  if (first === undefined) {
    const fallback = LETTER_OR_DIGIT.exec(name)?.[0] ?? '';
    return fallback.toLocaleUpperCase('en-US');
  }
  const letters =
    second === undefined
      ? firstCharacter(first)
      : `${firstCharacter(first)}${firstCharacter(second)}`;
  return letters.toLocaleUpperCase('en-US');
}
