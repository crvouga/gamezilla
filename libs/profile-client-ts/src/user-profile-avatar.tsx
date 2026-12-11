import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { Avatar, type AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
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
 * generic silhouette when no row exists. While the row loads, a plain plate
 * of the same size holds the face's place.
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
      fallback={<Avatar size={props.size} ring={false} />}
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
