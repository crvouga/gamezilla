/**
 * DiceBear style registry.
 *
 * The style art is most of what an avatar costs to download (about 2 MB for
 * every style), so it is not part of the opening: each style loads on its
 * own when a face first needs it, and the profile sub loads them all once the
 * opening is on screen.
 */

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

/** Every DiceBear style is offered: a style the list misses fails to compile. */
const EVERY_STYLE_LISTED: Exclude<keyof typeof loaders, StyleKey> extends never
  ? true
  : never = true;
void EVERY_STYLE_LISTED;

export type AvatarStyle = Style<Record<string, unknown>>;

/** The look a face gets when its stored style is one we do not know. */
export const DEFAULT_STYLE_KEY: StyleKey = 'funEmoji';

const ACRONYMS = new Set(['svg', 'ui', 'api']);

/** Human-readable label for a style key (e.g. `pixelArt` → "Pixel art"). */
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
  return (STYLE_KEYS as readonly string[]).includes(key);
}

export function styleKeyOrDefault(key: string): StyleKey {
  return isStyleKey(key) ? key : DEFAULT_STYLE_KEY;
}

const loaded = new Map<StyleKey, AvatarStyle>();
const loading = new Map<StyleKey, Promise<AvatarStyle>>();

/** The style's art if it has loaded, else `undefined`. Unknown keys read the default. */
export function loadedAvatarStyle(key: string): AvatarStyle | undefined {
  return loaded.get(styleKeyOrDefault(key));
}

/**
 * Loads one style's art, once. A failed load (no connection) is forgotten,
 * so the next face that needs the style tries again.
 */
export function loadAvatarStyle(key: string): Promise<AvatarStyle> {
  const styleKey = styleKeyOrDefault(key);
  const ready = loaded.get(styleKey);
  if (ready !== undefined) return Promise.resolve(ready);
  const pending = loading.get(styleKey);
  if (pending !== undefined) return pending;
  // Each loader resolves to its own style's module; all are styles.
  const load = loaders[styleKey] as () => Promise<unknown>;
  const started = load().then(
    (style) => {
      const art = style as AvatarStyle;
      loaded.set(styleKey, art);
      loading.delete(styleKey);
      return art;
    },
    (error: unknown) => {
      loading.delete(styleKey);
      throw error;
    }
  );
  loading.set(styleKey, started);
  return started;
}

/** Loads every style's art; settles when each has loaded or failed. */
export async function loadAllAvatarStyles(): Promise<void> {
  await Promise.allSettled(STYLE_KEYS.map((key) => loadAvatarStyle(key)));
}
