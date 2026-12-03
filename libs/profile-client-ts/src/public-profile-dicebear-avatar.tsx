import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { resolveAvatarSeed } from '@libs/profile-shared-ts/avatar-config';
import { profileAvatarSvg } from '@libs/profile-shared-ts/profile-dicebear';
import { Avatar, type AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { avatarStyle } from './avatar-style';

export type ProfileDiceBearAvatarProps = {
  config: AvatarConfig;
  /** Profile or host `entityId` when `config.seed` is empty (legacy / in-editor). */
  fallbackSeed?: string | undefined;
  size: AvatarSizeName;
};

const DICEBEAR_SOURCE_SIZE = 96;

/**
 * Generates a DiceBear SVG from a stored {@link AvatarConfig} and renders
 * it inside the generic {@link Avatar} primitive. Until the style's art has
 * loaded the avatar is its empty circle.
 */
export function ProfileDiceBearAvatar(
  props: ProfileDiceBearAvatarProps
): JSX.Element {
  const svg = createMemo(() => {
    const style = avatarStyle(props.config.style);
    return style === undefined
      ? undefined
      : profileAvatarSvg(
          style,
          {
            style: props.config.style,
            seed: resolveAvatarSeed(props.config, props.fallbackSeed ?? ''),
            options: props.config.options,
          },
          DICEBEAR_SOURCE_SIZE
        );
  });
  return <Avatar size={props.size} background="surface" svg={svg()} />;
}
