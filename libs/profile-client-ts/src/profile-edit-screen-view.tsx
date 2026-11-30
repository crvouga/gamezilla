import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import {
  ArchiveArt,
  ProfileArt,
  ThemeArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Skeleton } from '@pkgs/ui-root-client-ts/skeleton';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { DeviceAvatar } from './device-avatar';
import { ProfileAvatarFigure } from './profile-avatar-figure';
import type {
  ProfileIdentity,
  ProfileScreenStatus,
} from './profile-screen-view';
import { UserUsernameView } from './user-username-view';

export type ProfileEditScreenViewProps = {
  readonly identity: ProfileIdentity | null;
  readonly status: ProfileScreenStatus;
  readonly onRetry: () => void;
  readonly onOpenPrivacy: () => void;
  readonly onOpenUsername: () => void;
  readonly onOpenAvatar: () => void;
};

/** Routes for the person's visible name and face, with a preview of their current choices. */
function IdentityChoices(props: ProfileEditScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuSection title={<Trans>Player identity</Trans>}>
      <MenuRow
        title={t`Username`}
        caption={t`How people find you in search`}
        leading={<ProfileArt />}
        value={
          <Switch>
            <Match when={props.status === 'loading'}>
              <Skeleton width={64} height={16} />
            </Match>
            <Match when={props.status === 'ready' && props.identity}>
              {(person) => (
                <UserUsernameView
                  profileId={person().profileId}
                  username={person().username}
                  isBot={person().isBot}
                  numberOfLines={1}
                />
              )}
            </Match>
          </Switch>
        }
        onClick={props.onOpenUsername}
        dataSet={{ testid: Handles.profileEditUsername }}
      />
      <MenuRow
        title={t`Avatar`}
        caption={t`Choose your look and colors`}
        leading={<ThemeArt />}
        value={
          <Switch>
            <Match when={props.status === 'loading'}>
              <Skeleton width={40} height={40} shape="circle" />
            </Match>
            <Match when={props.status === 'ready' && props.identity}>
              {(person) => (
                <ProfileAvatarFigure>
                  <DeviceAvatar
                    avatarConfig={person().avatarConfig}
                    seedFallback={person().profileId}
                    size={40}
                  />
                </ProfileAvatarFigure>
              )}
            </Match>
          </Switch>
        }
        onClick={props.onOpenAvatar}
        dataSet={{ testid: Handles.profileEditAvatar }}
      />
    </MenuSection>
  );
}

/** The edit menu groups public identity choices separately from private account data. */
export function ProfileEditScreenView(
  props: ProfileEditScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <MenuScreen
      screenId="profile-edit"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Edit profile</Trans> },
      ]}
    >
      <Show when={props.status === 'failed'}>
        <ErrorState
          variant="compact"
          title={<Trans>Your profile could not be loaded</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: props.onRetry }}
        />
      </Show>
      <IdentityChoices {...props} />
      <MenuSection title={<Trans>Account data</Trans>}>
        <MenuRow
          title={t`Account privacy`}
          caption={t`Export your data or permanently delete your account`}
          leading={<ArchiveArt />}
          onClick={props.onOpenPrivacy}
          dataSet={{ testid: 'profile-privacy' }}
        />
      </MenuSection>
    </MenuScreen>
  );
}
