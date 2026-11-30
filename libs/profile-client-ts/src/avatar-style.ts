import type { AvatarStyle } from '@libs/profile-shared-ts/dicebear-styles';
import {
  loadAllAvatarStyles,
  loadAvatarStyle,
  loadedAvatarStyle,
} from '@libs/profile-shared-ts/dicebear-styles';
import { createRoot, createSignal } from 'solid-js';

const [arrivals, setArrivals] = createRoot(() => createSignal(0));
const arrived = (): void => {
  setArrivals((count) => count + 1);
};

export function avatarStyle(key: string): AvatarStyle | undefined {
  arrivals();
  const style = loadedAvatarStyle(key);
  if (style === undefined) {
    loadAvatarStyle(key).then(arrived, () => undefined);
  }
  return style;
}

export async function prefetchAvatarStyles(): Promise<void> {
  await loadAllAvatarStyles();
  arrived();
}
