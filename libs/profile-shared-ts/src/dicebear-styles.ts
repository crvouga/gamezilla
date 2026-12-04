import * as loaders from '@dicebear/collection/async';
import type { Style } from '@dicebear/core';

export const STYLE_KEYS = [
  'adventurer',
  'adventurerNeutral',
  'avataaars',
  'avataaarsNeutral',
  'bigEars',
  'bigEarsNeutral',
  'bigSmile',
  'bottts',
  'botttsNeutral',
  'croodles',
  'croodlesNeutral',
  'dylan',
  'funEmoji',
  'glass',
  'icons',
  'identicon',
  'initials',
  'lorelei',
  'loreleiNeutral',
  'micah',
  'miniavs',
  'notionists',
  'notionistsNeutral',
  'openPeeps',
  'personas',
  'pixelArt',
  'pixelArtNeutral',
  'rings',
  'shapes',
  'thumbs',
  'toonHead',
] as const satisfies readonly (keyof typeof loaders)[];

export type StyleKey = (typeof STYLE_KEYS)[number];

const EVERY_STYLE_LISTED: Exclude<keyof typeof loaders, StyleKey> extends never
  ? true
  : never = true;
void EVERY_STYLE_LISTED;

export type AvatarStyle = Style<Record<string, unknown>>;

export const DEFAULT_STYLE_KEY: StyleKey = 'funEmoji';

const ACRONYMS = new Set(['svg', 'ui', 'api']);

export function styleLabel(key: StyleKey): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^[a-z]/, (c) => c.toUpperCase())
    .split(' ')
    .map((word) =>
      ACRONYMS.has(word.toLowerCase()) ? word.toUpperCase() : word
    )
    .join(' ');
}

export function isStyleKey(key: string): key is StyleKey {
  return STYLE_KEYS.some((styleKey) => styleKey === key);
}

export function styleKeyOrDefault(key: string): StyleKey {
  return isStyleKey(key) ? key : DEFAULT_STYLE_KEY;
}

const loaded = new Map<StyleKey, AvatarStyle>();
const loading = new Map<StyleKey, Promise<AvatarStyle>>();

export function loadedAvatarStyle(key: string): AvatarStyle | undefined {
  return loaded.get(styleKeyOrDefault(key));
}

function isAvatarStyle(value: unknown): value is AvatarStyle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'create' in value &&
    typeof value.create === 'function'
  );
}

export function loadAvatarStyle(key: string): Promise<AvatarStyle> {
  const styleKey = styleKeyOrDefault(key);
  const ready = loaded.get(styleKey);
  if (ready !== undefined) return Promise.resolve(ready);
  const pending = loading.get(styleKey);
  if (pending !== undefined) return pending;
  const load: () => Promise<unknown> = loaders[styleKey];
  const started = load()
    .then((style) => {
      if (!isAvatarStyle(style)) {
        throw new TypeError(
          `DiceBear loader for ${styleKey} returned no style`
        );
      }
      loaded.set(styleKey, style);
      return style;
    })
    .finally(() => {
      loading.delete(styleKey);
    });
  loading.set(styleKey, started);
  return started;
}

export async function loadAllAvatarStyles(): Promise<void> {
  await Promise.allSettled(STYLE_KEYS.map((key) => loadAvatarStyle(key)));
}
