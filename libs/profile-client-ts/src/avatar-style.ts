import type { AvatarStyle } from '@libs/profile-shared-ts/dicebear-styles';
import {
  loadAllAvatarStyles,
  loadAvatarStyle,
  loadedAvatarStyle,
} from '@libs/profile-shared-ts/dicebear-styles';
import { createRoot, createSignal } from 'solid-js';

/**
 * Bumped whenever a style's art arrives, so faces drawn without it redraw.
 * Module-wide on purpose: the art it tracks is cached module-wide too, and
 * avatars only render in the browser.
 */
const [arrivals, setArrivals] = createRoot(() => createSignal(0));
const arrived = (): void => {
  setArrivals((count) => count + 1);
};

/**
 * Reactive read of a style's art: `undefined` until it has loaded, and asking
 * starts the load. A face shows its empty circle until then.
 */
export function avatarStyle(key: string): AvatarStyle | undefined {
  arrivals();
  const style = loadedAvatarStyle(key);
  if (style === undefined) {
    // A failed load leaves the empty circle; the next read tries again.
    loadAvatarStyle(key).then(arrived, () => undefined);
  }
  return style;
}

/** Loads every style's art after the opening, so faces never wait for it. */
export async function prefetchAvatarStyles(): Promise<void> {
  await loadAllAvatarStyles();
  arrived();
}
