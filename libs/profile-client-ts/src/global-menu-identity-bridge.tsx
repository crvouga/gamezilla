import {
  BOOT_GLOBAL_MENU_IDENTITY,
  useGlobalMenuIdentityPublisher,
} from '@libs/app-env-client-ts/global-menu-identity-context';
import { useSessionAccountEmail } from '@libs/auth-client-ts/use-current-user';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameLabel } from '@libs/moderation-shared-ts/display';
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
import { useProfileColumn } from './use-profile-column';

function PublishIdentity(props: {
  readonly profileId: string | null;
  readonly username: Accessor<string | null>;
  readonly avatarConfigRaw: Accessor<string | null>;
}): JSX.Element {
  const publish = useGlobalMenuIdentityPublisher();
  const moderation = useModeration();
  const email = useSessionAccountEmail();
  const avatarConfig = createMemo(() =>
    parseAvatarConfig(props.avatarConfigRaw())
  );
  createEffect(
    () => {
      const profileId = props.profileId;
      return {
        usernameLabel:
          profileId === null
            ? null
            : usernameLabel(moderation(), props.username(), profileId),
        email: email(),
      };
    },
    (identity) => {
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
  const username = useProfileColumn(() => props.profileId, 'username');
  const avatarConfigRaw = useProfileColumn(
    () => props.profileId,
    'avatarConfig'
  );
  return (
    <PublishIdentity
      profileId={props.profileId}
      username={username}
      avatarConfigRaw={avatarConfigRaw}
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
          />
        }
      >
        {(id) => <PublishFromProfile profileId={id} />}
      </Show>
      {props.children}
    </>
  );
}
