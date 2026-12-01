import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';

export type SpaceHostAvatarProps = {
  spaceId: string;
  size: AvatarSizeName;
  vividBackdrop?: boolean;
};

export function SpaceHostAvatar(props: SpaceHostAvatarProps): JSX.Element {
  const host = useSpaceHostMembershipDisplay(() => props.spaceId);
  return (
    <UserProfileAvatar
      profileId={host()?.profileId ?? null}
      size={props.size}
      vividBackdrop={props.vividBackdrop ?? false}
    />
  );
}
