import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import { Skeleton } from '@pkgs/ui-root-client-ts/skeleton';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { DeviceAvatar } from './device-avatar';
import { useProfileColumn } from './use-profile-column';

export type UserProfileAvatarProps = {
  /** Profile entity id (account or install id). `null` renders nothing. */
  profileId: string | null;
  size: AvatarSizeName;
  /** The name shown beside the face; its initials stand in for a missing picture. */
  name?: string | null | undefined;
  vividBackdrop?: boolean | undefined;
};

/**
 * Avatar for any profile id. Reads avatar_config inline; falls back to a
 * generic silhouette when no row exists.
 */
export function UserProfileAvatar(props: UserProfileAvatarProps): JSX.Element {
  const profileId = () => (props.profileId === null ? null : props.profileId);
  return (
    <Show when={profileId()} keyed>
      {(id) => (
        <UserProfileAvatarInner
          profileId={id}
          name={props.name}
          size={props.size}
          vividBackdrop={props.vividBackdrop ?? false}
        />
      )}
    </Show>
  );
}

function UserProfileAvatarInner(props: {
  profileId: string;
  name: string | null | undefined;
  size: AvatarSizeName;
  vividBackdrop: boolean;
}): JSX.Element {
  const raw = useProfileColumn(() => props.profileId, 'avatarConfig');
  const avatarConfig = createMemo(() => parseAvatarConfig(raw.value()));
  return (
    <Show
      when={!raw.isLoading()}
      fallback={<Skeleton size={props.size} shape="circle" />}
    >
      <DeviceAvatar
        avatarConfig={avatarConfig()}
        seedFallback={props.profileId}
        name={props.name}
        size={props.size}
        vividBackdrop={props.vividBackdrop}
      />
    </Show>
  );
}
