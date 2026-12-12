import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { SquarePenIcon } from '@pkgs/ui-root-client-ts/icons';
import { SettingsArt } from '@pkgs/ui-root-client-ts/illustration';
import { Layer } from '@pkgs/ui-root-client-ts/layer';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { ProfileScreenLayout } from '@pkgs/ui-root-client-ts/profile-screen-layout';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { DeviceAvatar } from './device-avatar';
import { ProfileAvatarFigure } from './profile-avatar-figure';
import { ProfileBioMetaView } from './profile-bio-meta-view';
import type { ProfileTabKey } from './social-profile-tabs-view';
import { UserUsernameView } from './user-username-view';
import {
  type UsernameChange,
  UsernameChangeFeedbackView,
} from './username-change-feedback-view';

export type ProfileScreenStatus = 'loading' | 'failed' | 'ready';

export type ProfileIdentity = {
  readonly profileId: string;
  readonly username: string | null;
  readonly avatarConfig: AvatarConfig | null;
  readonly isBot: boolean;
  readonly joinedAt: string | null;
};

export type ProfileScreenViewProps = {
  readonly status: ProfileScreenStatus;
  /** Null until the session has an id; the avatar then shows a silhouette. */
  readonly identity: ProfileIdentity | null;
  /** The alias others see while the username is no longer allowed. */
  readonly standInName: string | null;
  /** The last username change, while it is shared or after it was refused. */
  readonly usernameChange: UsernameChange | null;
  /** Inline notice for a refused avatar change, under the identity. */
  readonly notice?: JSX.Element;
  /** The friends panel's row to the friends list (signed-in; guests open sign-in on tap). */
  readonly friendsStats?: JSX.Element | undefined;
  /** How many friends, as the number the identity's Friends fact shows. */
  readonly friendsCount?: JSX.Element | undefined;
  /** The friends panel's action rows, under the count (Find friends). */
  readonly friendsActions?: JSX.Element | undefined;
  /**
   * The rooms friends are in right now, each with Join: the page's main
   * section, drawn by the friends sub (nothing while nobody is playing).
   */
  readonly friendsPlaying?: JSX.Element | undefined;
  readonly matchActivity?: JSX.Element;
  readonly leaderboard?: JSX.Element;
  readonly profileView?: UserProfileViewResult | null | undefined;
  readonly tabsContent?: JSX.Element | undefined;
  readonly onSelectTab?: ((tab: ProfileTabKey) => void) | undefined;
  readonly onOpenFriends?: (() => void) | undefined;
  readonly onOpenPrivacy?: (() => void) | undefined;
  readonly onShareProfile?: (() => void) | undefined;
  readonly onChangeAvatar: () => void;
  readonly onEditProfile: () => void;
  /** Opens Settings (sound, account and the rest). */
  readonly onOpenSettings: () => void;
  readonly onChooseUsername: () => void;
  readonly onRetry: () => void;
};

function ProfileName(
  props: Pick<ProfileScreenViewProps, 'status' | 'identity'>
): JSX.Element {
  return (
    <StackVertical minHeight="control" justify="center">
      <Show when={props.status !== 'loading'} fallback={<Spinner size="md" />}>
        <Show when={props.identity}>
          {(identity) => (
            <UserUsernameView
              profileId={identity().profileId}
              username={identity().username}
              isBot={identity().isBot}
              variant={
                (identity().username?.length ?? 0) > LONG_USERNAME
                  ? 'subtitle'
                  : 'title'
              }
              align="start"
              dataSet={{ testid: Handles.profileDisplayUsername }}
            />
          )}
        </Show>
      </Show>
    </StackVertical>
  );
}

function ProfileNotices(
  props: Pick<
    ProfileScreenViewProps,
    | 'status'
    | 'standInName'
    | 'usernameChange'
    | 'notice'
    | 'onRetry'
    | 'onChooseUsername'
  >
): JSX.Element {
  return (
    <>
      <Show when={props.status === 'failed'}>
        <ErrorState
          variant="compact"
          title={<Trans>Your profile could not be loaded</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: () => props.onRetry() }}
          dataSet={{ testid: 'profile-load-error' }}
        />
      </Show>
      <ToastStack>
        <Show when={props.standInName}>
          {(alias) => <StandInNoticeView alias={alias()} />}
        </Show>
      </ToastStack>
      {props.notice}
      <UsernameChangeFeedbackView
        change={props.usernameChange}
        onChoose={() => props.onChooseUsername()}
      />
    </>
  );
}

function StandInNoticeView(props: { readonly alias: string }): JSX.Element {
  const { t } = useLingui();
  const notice = (alias: string) =>
    t`Other people see you as ${alias} until you choose a new username`;
  return (
    <Notice dataSet={{ testid: Handles.profileStandInNotice }}>
      {notice(props.alias)}
    </Notice>
  );
}

const EDIT_BADGE_ICON_SIZE = 'sm';
const LONG_USERNAME = 16;
const AVATAR_SIZE = 'xl';

function useJoinedLabel(joinedAt: () => string | null): () => string | null {
  const { i18n } = useLingui();
  return () => {
    const at = joinedAt();
    if (at === null) return null;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return null;
    return dateTimeFormat(i18n().locale, {
      month: 'long',
      year: 'numeric',
    }).format(date);
  };
}

function ProfileFriendsFact(props: {
  readonly count: JSX.Element;
  readonly onOpenFriends: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const fact = () => (
    <StackHorizontal align="center" gap="xs">
      <P variant="caption">
        <Trans>Friends</Trans>
      </P>
      {props.count}
    </StackHorizontal>
  );
  return (
    <Show when={props.onOpenFriends} fallback={fact()}>
      {(open) => (
        <Pressable
          onPress={open()}
          aria-label={t`All friends`}
          testId={Handles.profileFriendsStats}
        >
          {fact()}
        </Pressable>
      )}
    </Show>
  );
}

function ProfileFacts(props: {
  readonly friendsCount: JSX.Element | undefined;
  readonly onOpenFriends: (() => void) | undefined;
  readonly joinedAt: string | null;
}): JSX.Element {
  const joined = useJoinedLabel(() => props.joinedAt);
  return (
    <Show when={props.friendsCount !== undefined || joined() !== null}>
      <StackHorizontal
        wrap
        align="center"
        gap="md"
        testId={Handles.profileFacts}
      >
        <Show when={props.friendsCount !== undefined}>
          <ProfileFriendsFact
            count={props.friendsCount}
            onOpenFriends={props.onOpenFriends}
          />
        </Show>
        <Show when={joined()}>
          {(month) => (
            <P variant="caption" tone="secondary">
              <Trans>Joined {month()}</Trans>
            </P>
          )}
        </Show>
      </StackHorizontal>
    </Show>
  );
}

function ProfileAvatarButton(
  props: Pick<ProfileScreenViewProps, 'identity' | 'onChangeAvatar'>
): JSX.Element {
  const { t } = useLingui();
  return (
    <Pressable
      onPress={() => props.onChangeAvatar()}
      shape="round"
      aria-label={t`Change avatar`}
      testId="profile-change-avatar"
    >
      <StackVertical>
        <ProfileAvatarFigure>
          <DeviceAvatar
            avatarConfig={props.identity?.avatarConfig ?? null}
            seedFallback={props.identity?.profileId ?? 'pending'}
            size={AVATAR_SIZE}
            vividBackdrop={false}
          />
        </ProfileAvatarFigure>
        <Layer inset="parent" align="end" justify="end" passThrough aria-hidden>
          <Surface kind="frame" padding="xs">
            <SquarePenIcon size={EDIT_BADGE_ICON_SIZE} />
          </Surface>
        </Layer>
      </StackVertical>
    </Pressable>
  );
}

function ProfileIdentityWords(
  props: Pick<
    ProfileScreenViewProps,
    'status' | 'identity' | 'friendsCount' | 'onOpenFriends' | 'profileView'
  >
): JSX.Element {
  return (
    <>
      <ProfileName status={props.status} identity={props.identity} />
      <Show when={props.status !== 'loading'}>
        <Show when={props.profileView?.displayName}>
          {(name) => (
            <P variant="label" tone="secondary" lines={1}>
              {name()}
            </P>
          )}
        </Show>
        <ProfileFacts
          friendsCount={props.friendsCount}
          onOpenFriends={props.onOpenFriends}
          joinedAt={props.identity?.joinedAt ?? null}
        />
      </Show>
    </>
  );
}

function ProfileIdentityActions(
  props: Pick<
    ProfileScreenViewProps,
    'onEditProfile' | 'onOpenPrivacy' | 'onShareProfile'
  >
): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal width="full" wrap gap="sm">
      <Button
        title={t`Edit profile`}
        intent="neutral"
        variant="outline"
        flex="content"
        onClick={() => props.onEditProfile()}
        dataSet={{ testid: Handles.profileEdit }}
      />
      <Show when={props.onOpenPrivacy !== undefined}>
        <Button
          title={t`Privacy`}
          intent="neutral"
          variant="outline"
          flex="content"
          onClick={() => props.onOpenPrivacy?.()}
          dataSet={{ testid: 'profile-open-privacy' }}
        />
      </Show>
      <Show when={props.onShareProfile !== undefined}>
        <Button
          title={t`Share`}
          intent="neutral"
          variant="outline"
          flex="content"
          onClick={() => props.onShareProfile?.()}
          dataSet={{ testid: 'profile-share' }}
        />
      </Show>
    </StackHorizontal>
  );
}

function ProfileRail(
  props: Pick<
    ProfileScreenViewProps,
    'leaderboard' | 'friendsStats' | 'friendsActions' | 'onOpenSettings'
  >
): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      {props.leaderboard}
      <MenuSection title={<Trans>People and settings</Trans>}>
        {props.friendsStats}
        {props.friendsActions}
        <MenuRow
          title={t`Settings`}
          caption={t`Account, sound and more`}
          leading={<SettingsArt />}
          onClick={props.onOpenSettings}
        />
      </MenuSection>
    </>
  );
}

function ProfileScreenRail(props: ProfileScreenViewProps): JSX.Element {
  return (
    <ProfileRail
      leaderboard={props.leaderboard}
      friendsStats={props.friendsStats}
      friendsActions={props.friendsActions}
      onOpenSettings={props.onOpenSettings}
    />
  );
}

/**
 * The player's identity card (picture, name, facts and shortcuts) leads into
 * their stats, recent matches and friends' live rooms. Opponent standings and
 * social destinations share the desktop rail and follow the match record on
 * smaller screens.
 */
export function ProfileScreenView(props: ProfileScreenViewProps): JSX.Element {
  return (
    <Show when={props.status} keyed>
      {(status) => (
        <Show
          when={status !== 'loading'}
          fallback={
            <ContentScreen
              screenId="profile"
              breadcrumbs={[{ name: <Trans>Profile</Trans> }]}
              width="list"
            >
              <LoadingState variant="compact" />
            </ContentScreen>
          }
        >
          <LoadedProfile {...props} />
        </Show>
      )}
    </Show>
  );
}

function LoadedProfile(props: ProfileScreenViewProps): JSX.Element {
  return (
    <ProfileScreenLayout
      screenId="profile"
      breadcrumbs={[{ name: <Trans>Profile</Trans> }]}
      avatar={
        <ProfileAvatarButton
          identity={props.identity}
          onChangeAvatar={props.onChangeAvatar}
        />
      }
      identity={
        <ProfileIdentityWords
          status={props.status}
          identity={props.identity}
          friendsCount={props.friendsCount}
          onOpenFriends={
            props.tabsContent === undefined ? undefined : props.onOpenFriends
          }
          profileView={props.profileView}
        />
      }
      identityActions={
        <ProfileIdentityActions
          onEditProfile={props.onEditProfile}
          onOpenPrivacy={props.onOpenPrivacy}
          onShareProfile={props.onShareProfile}
        />
      }
      identityBanner
      rail={
        props.tabsContent === undefined ? (
          <ProfileScreenRail {...props} />
        ) : undefined
      }
    >
      <ProfileNotices
        status={props.status}
        standInName={props.standInName}
        usernameChange={props.usernameChange}
        notice={props.notice}
        onRetry={props.onRetry}
        onChooseUsername={props.onChooseUsername}
      />
      <Show when={props.status !== 'loading'}>
        <ProfileBioMetaView
          view={props.profileView ?? null}
          hideFriendsCount={props.friendsCount !== undefined}
          onSelectTab={(tab) => props.onSelectTab?.(tab)}
        />
      </Show>
      {props.tabsContent ?? (
        <>
          {props.matchActivity}
          {props.friendsPlaying}
        </>
      )}
    </ProfileScreenLayout>
  );
}
