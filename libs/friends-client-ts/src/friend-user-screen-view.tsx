import type { FriendActionMutations } from '@libs/friends-shared-ts/friend-action-types';
import type {
  FriendProfile,
  FriendshipStatus,
} from '@libs/friends-shared-ts/friends-types';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { ProfileBioMetaView } from '@libs/profile-client-ts/profile-bio-meta-view';
import type { ProfileTabKey } from '@libs/profile-client-ts/social-profile-tabs-view';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CollectionScreen } from '@pkgs/ui-root-client-ts/collection-screen';
import { EllipsisIcon, ShareIcon } from '@pkgs/ui-root-client-ts/icons';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { ProfileScreenLayout } from '@pkgs/ui-root-client-ts/profile-screen-layout';
import type { ScreenBaseAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { FriendProfileAvatar } from './friend-profile-avatar';
import { FriendProfileHeader } from './friend-profile-header';
import {
  FriendRequestFeedbackView,
  type FriendRequestOutcome,
} from './friend-request-feedback-view';
import { FriendUserDangerModals } from './friend-user-danger-modals';
import type { FriendUserPresence } from './friend-user-screen-content';
import {
  FriendUserIdentityActions,
  FriendUserPlaceholder,
} from './friend-user-screen-content';
import { useFriendUserOverflowMenu } from './use-friend-user-overflow-menu';
import { friendUserBreadcrumbName } from './use-friend-user-profile';

export type FriendUserConfirming = 'remove' | 'block' | null;

export type FriendUserScreenViewProps = {
  readonly presence: FriendUserPresence;
  /** The person as this device knows them (username empty until synced). */
  readonly profile: FriendProfile;
  readonly status: FriendshipStatus;
  /** The last friend request to them, while shared or after it was refused. */
  readonly requestOutcome: FriendRequestOutcome | null;
  /** The friend pills' mutations, bound to this person. */
  readonly actions: FriendActionMutations;
  /** Why the last Add was refused, so the pill can say so. */
  readonly addFailureCode: string | null;
  readonly confirming: FriendUserConfirming;
  /** Set when the person may not use friends; replaces the whole profile. */
  readonly denial?: DenialView | undefined;
  /** Inline notice for a refused friend change, under the identity. */
  readonly notice?: JSX.Element;
  readonly profileView?: UserProfileViewResult | null | undefined;
  /** What they are doing in a live space now, under their name. */
  readonly liveStatus?: JSX.Element | undefined;
  /** Join (or Open) the live space they are in, among their actions. */
  readonly liveAction?: JSX.Element | undefined;
  readonly tabsContent?: JSX.Element | undefined;
  readonly onSelectTab?: ((tab: ProfileTabKey) => void) | undefined;
  readonly onShareProfile?: (() => void) | undefined;
  readonly onRetry: () => void;
  /** A pill's mutation succeeded: refresh what the profile shows. */
  readonly onChanged: () => void;
  readonly onRequestRemove: () => void;
  readonly onRequestBlock: () => void;
  readonly onCancelConfirm: () => void;
  /** Removes the friend; the dialog shows dismissible success or a retryable error. */
  readonly onRemove: () => Promise<void>;
  /** Blocks the person; the dialog shows dismissible success or a retryable error. */
  readonly onBlock: () => Promise<void>;
};

function useMenuActions(props: FriendUserScreenViewProps) {
  return useFriendUserOverflowMenu({
    status: () => props.status,
    onRemove: () => props.onRequestRemove(),
    onBlock: () => props.onRequestBlock(),
    username: () => storedText(props.profile.username),
    onShare: () => props.onShareProfile,
  });
}

function useHeaderActions(props: FriendUserScreenViewProps) {
  const menuActions = useMenuActions(props);
  const mode = useLayoutMode();
  return createMemo((): ScreenBaseAction[] => {
    if (props.presence !== 'shown' || mode() === 'wide') return [];
    return menuActions().map((action) => ({
      type: action.type,
      icon: action.icon,
      label: action.label,
      onClick: action.onPress,
      overflow: 'always' as const,
      ...(action.endsGroup === true ? { endsGroup: true } : {}),
      dataSet: action.dataSet,
    }));
  });
}

function WideMenu(props: FriendUserScreenViewProps): JSX.Element {
  const { t } = useLingui();
  const menuActions = useMenuActions(props);
  const mode = useLayoutMode();
  return (
    <Show when={mode() === 'wide'}>
      <OverflowMenuButton
        aria-label={t`More`}
        icon={EllipsisIcon}
        placement="bottom-end"
        actions={menuActions().map((action) => ({
          id: action.id,
          label: action.label,
          icon: action.icon,
          onClick: action.onPress,
          tone: action.type,
          endsGroup: action.endsGroup,
          dataSet: action.dataSet,
        }))}
      />
    </Show>
  );
}

function ShareProfileButton(props: {
  readonly grow: boolean;
  readonly onShare: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      title={t`Share`}
      aria-label={t`Share profile`}
      intent="neutral"
      variant="outline"
      icon={ShareIcon}
      flex={props.grow ? 1 : undefined}
      onClick={() => props.onShare()}
      dataSet={{ testid: 'friend-profile-share' }}
    />
  );
}

function isSettled(status: FriendshipStatus): boolean {
  return status === 'friends' || status === 'blocked_by_them';
}

function showsShareInRow(
  status: FriendshipStatus,
  mode: ReturnType<typeof useLayoutMode>
): boolean {
  return status !== 'pending_incoming' || mode() === 'wide';
}

function FriendUserActionsRow(props: FriendUserScreenViewProps): JSX.Element {
  const mode = useLayoutMode();
  return (
    <StackHorizontal width="full" align="end" gap="sm">
      <Show when={props.status === 'friends'}>{props.liveAction}</Show>
      <Show when={!isSettled(props.status)}>
        <StackVertical grow>
          <FriendUserIdentityActions
            profile={props.profile}
            status={props.status}
            mutations={props.actions}
            addFailureCode={props.addFailureCode}
            onChanged={() => props.onChanged()}
          />
        </StackVertical>
      </Show>
      <Show when={showsShareInRow(props.status, mode) && props.onShareProfile}>
        {(share) => (
          <ShareProfileButton
            grow={isSettled(props.status) && mode() !== 'wide'}
            onShare={() => share()()}
          />
        )}
      </Show>
      <WideMenu {...props} />
    </StackHorizontal>
  );
}

function FriendUserWords(props: FriendUserScreenViewProps): JSX.Element {
  return (
    <FriendProfileHeader
      profile={props.profile}
      joinedAt={props.profileView?.joinedAt}
      status={
        <>
          <Show when={isSettled(props.status)}>
            <FriendUserIdentityActions
              profile={props.profile}
              status={props.status}
              mutations={props.actions}
              addFailureCode={props.addFailureCode}
              onChanged={() => props.onChanged()}
            />
          </Show>
          {props.liveStatus}
        </>
      }
    />
  );
}

function useFriendUserBreadcrumbs(props: FriendUserScreenViewProps) {
  const moderation = useModeration();
  const heading = () => {
    if (props.presence === 'deleted') return <Trans>Account deleted</Trans>;
    if (props.presence === 'unavailable')
      return <Trans>Profile unavailable</Trans>;
    return friendUserBreadcrumbName(
      moderation(),
      props.profile,
      props.profile.userId
    );
  };
  return createMemo(() => [
    { name: <Trans>Profile</Trans>, href: '/profile' },
    { name: heading() },
  ]);
}

function FriendUserShownView(props: FriendUserScreenViewProps): JSX.Element {
  const headerActions = useHeaderActions(props);
  const breadcrumbs = useFriendUserBreadcrumbs(props);
  return (
    <ProfileScreenLayout
      screenId="friend-user"
      breadcrumbs={breadcrumbs()}
      actions={headerActions()}
      avatar={<FriendProfileAvatar profile={props.profile} size="xl" />}
      identity={<FriendUserWords {...props} />}
      identityActions={<FriendUserActionsRow {...props} />}
      identityBanner
    >
      <FriendRequestFeedbackView outcome={props.requestOutcome} />
      {props.notice}
      <ProfileBioMetaView
        view={props.profileView ?? null}
        onSelectTab={(tab) => props.onSelectTab?.(tab)}
      />
      {props.tabsContent}
      <FriendUserDangerModals
        username={storedText(props.profile.username)}
        removeOpen={props.confirming === 'remove'}
        blockOpen={props.confirming === 'block'}
        onCloseRemove={() => props.onCancelConfirm()}
        onCloseBlock={() => props.onCancelConfirm()}
        onRemove={() => props.onRemove()}
        onBlock={() => props.onBlock()}
      />
    </ProfileScreenLayout>
  );
}

function FriendUserProfileView(props: FriendUserScreenViewProps): JSX.Element {
  const breadcrumbs = useFriendUserBreadcrumbs(props);
  const missing = () => (props.presence === 'shown' ? null : props.presence);
  return (
    <Show when={missing()} fallback={<FriendUserShownView {...props} />}>
      {(presence) => (
        <CollectionScreen screenId="friend-user" breadcrumbs={breadcrumbs()}>
          <FriendUserPlaceholder
            presence={presence()}
            onRetry={() => props.onRetry()}
          />
        </CollectionScreen>
      )}
    </Show>
  );
}

/**
 * `/profile/user/:userId`, presentational: another person's profile with
 * their friendship status pills, request outcome, Remove / Block confirms,
 * and its loading, unreachable, withdrawn and permission-denied states.
 * `FriendUserScreen` wires it to the sync engine and the friend mutations.
 */
export function FriendUserScreenView(
  props: FriendUserScreenViewProps
): JSX.Element {
  return (
    <Show when={props.denial} fallback={<FriendUserProfileView {...props} />}>
      {(denial) => (
        <CollectionScreen
          screenId="friends-permission-gate"
          breadcrumbs={[
            { name: <Trans>Profile</Trans>, href: '/profile' },
            { name: <Trans>Friends</Trans> },
          ]}
        >
          <DenialSurfaceView denial={denial()} />
        </CollectionScreen>
      )}
    </Show>
  );
}
