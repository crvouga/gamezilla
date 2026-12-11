import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { AvatarStyle } from '@libs/profile-shared-ts/dicebear-styles';
import {
  loadAllAvatarStyles,
  loadAvatarStyle,
  loadedAvatarStyle,
} from '@libs/profile-shared-ts/dicebear-styles';
import { deferredModule } from '@pkgs/async-root-client-ts/deferred-component';
import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';
import { createRoot, createSignal } from 'solid-js';

const AVATAR_RENDERER = deferredModule(
  () => import('@libs/profile-shared-ts/profile-dicebear')
);

const [arrivals, setArrivals] = createRoot(() => createSignal(0));
const arrived = (): void => {
  setArrivals((count) => count + 1);
};

const unavailable = createBoundedCache<string, true>(64);

export function avatarStyle(key: string): AvatarStyle | undefined {
  arrivals();
  const style = loadedAvatarStyle(key);
  if (style === undefined && !unavailable.has(key)) {
    loadAvatarStyle(key).then(arrived, () => {
      unavailable.set(key, true);
      arrived();
    });
  }
  return style;
}

export function avatarStyleSettled(key: string): boolean {
  return avatarStyle(key) !== undefined || unavailable.has(key);
}

export function renderAvatarSvg(
  config: AvatarConfig,
  size: number
): string | undefined {
  const style = avatarStyle(config.style);
  const renderer = AVATAR_RENDERER.peek();
  if (renderer === undefined) {
    AVATAR_RENDERER.load().then(arrived, () => undefined);
  }
  return style === undefined || renderer === undefined
    ? undefined
    : renderer.profileAvatarSvg(style, config, size);
}

export async function prefetchAvatarStyles(): Promise<void> {
  await Promise.all([loadAllAvatarStyles(), AVATAR_RENDERER.load()]);
  arrived();
}
