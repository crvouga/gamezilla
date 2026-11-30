import { createAvatar } from '@dicebear/core';
import type { AvatarConfig } from './avatar-config';
import type { AvatarStyle } from './dicebear-styles';

function sanitizeOptions(
  options: Record<string, unknown>
): Record<string, unknown> {
  const out = { ...options };
  delete out['seed'];
  delete out['size'];
  return out;
}

export function profileAvatarSvg(
  style: AvatarStyle,
  config: AvatarConfig,
  size: number
): string {
  const options = sanitizeOptions(config.options);
  return createAvatar(style, {
    ...options,
    seed: config.seed,
    size,
    randomizeIds: true,
  }).toString();
}
