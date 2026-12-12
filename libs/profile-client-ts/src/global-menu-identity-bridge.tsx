import {
  BOOT_GLOBAL_MENU_IDENTITY,
  useGlobalMenuIdentityPublisher,
} from '@libs/app-env-client-ts/global-menu-identity-context';
import { useSessionAccountEmail } from '@libs/auth-client-ts/use-current-user';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameLabel } from '@libs/moderation-shared-ts/display';
import type { UserWritten } from '@libs/moderation-shared-ts/user-written';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  onCleanup,
  Show,
} from 'solid-js';
import { DeviceAvatar } from './device-avatar';
import { useMyProfileId } from './public-use-my-profile-id';
import { useProfileColumn, useProfileUsername } from './use-profile-column';

function PublishIdentity(props: {
  readonly profileId: string | null;
  readonly username: Accessor<UserWritten<'username'> | null>;
  readonly avatarConfigRaw: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
}): JSX.Element {
  const publish = useGlobalMenuIdentityPublisher();
  const moderation = useModeration();
  const sessionEmail = useSessionAccountEmail();
  const avatarConfig = createMemo(() =>
    parseAvatarConfig(props.avatarConfigRaw())
  );
  createEffect(
    () => {
      const profileId = props.profileId;
      return {
        known: !props.isLoading() && !sessionEmail.isLoading(),
        usernameLabel:
          profileId === null
            ? null
            : usernameLabel(moderation(), props.username(), profileId),
        email: sessionEmail.email(),
      };
    },
    ({ known, ...identity }) => {
      if (!known) return;
      publish({
        ...identity,
        avatar: (size) => (
          <DeviceAvatar
            avatarConfig={avatarConfig()}
            seedFallback={props.profileId ?? 'guest'}
            size={size}
          />
        ),
      });
    }
  );
  onCleanup(() => publish(BOOT_GLOBAL_MENU_IDENTITY));
  return null;
}

function PublishFromProfile(props: {
  readonly profileId: string;
}): JSX.Element {
  const username = useProfileUsername(() => props.profileId);
  const avatarConfigRaw = useProfileColumn(
    () => props.profileId,
    'avatarConfig'
  );
  return (
    <PublishIdentity
      profileId={props.profileId}
      username={username.value}
      avatarConfigRaw={avatarConfigRaw.value}
      isLoading={() => username.isLoading() || avatarConfigRaw.isLoading()}
    />
  );
}

/** Mount under `SyncEngineProvider`. */
export function GlobalMenuIdentityLiveBridge(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const profileId = useMyProfileId();
  return (
    <>
      <Show
        when={profileId()}
        keyed
        fallback={
          <PublishIdentity
            profileId={null}
            username={() => null}
            avatarConfigRaw={() => null}
            isLoading={() => false}
          />
        }
      >
        {(id) => <PublishFromProfile profileId={id} />}
      </Show>
      {props.children}
    </>
  );
}
