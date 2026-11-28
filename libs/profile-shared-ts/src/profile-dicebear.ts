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

/**
 * SVG markup for a deterministic DiceBear avatar from a stored
 * {@link AvatarConfig}, drawn with its style's loaded art.
 */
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
