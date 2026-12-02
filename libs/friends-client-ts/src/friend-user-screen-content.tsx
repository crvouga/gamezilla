import type { FriendActionMutations } from '@libs/friends-shared-ts/friend-action-types';
import type {
  FriendProfile,
  FriendshipStatus,
} from '@libs/friends-shared-ts/friends-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';

import { Skeleton } from '@pkgs/ui-root-client-ts/skeleton';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import { FriendActionPillsForStatus } from './friend-action-pills-by-status';
import { FriendProfileHeader } from './friend-profile-header';
import {
  FriendRequestFeedbackView,
  type FriendRequestOutcome,
} from './friend-request-feedback-view';

export type FriendUserPresence =
  | 'loading'
  | 'unreachable'
  | 'unavailable'
  | 'deleted'
  | 'shown';

function UnavailableProfileState(props: {
  presence: FriendUserPresence;
}): JSX.Element {
  return (
    <EmptyState
      variant="compact"
      icon={ProfileArt}
      title={
        props.presence === 'deleted' ? (
          <Trans>Account deleted</Trans>
        ) : (
          <Trans>Profile unavailable</Trans>
        )
      }
      body={
        <>
          {props.presence === 'deleted' ? (
            <Trans>This account was deleted.</Trans>
          ) : (
            <Trans>This profile is no longer available.</Trans>
          )}{' '}
          <TextLink href="/profile/friends">
            <Trans>Return to Friends</Trans>
          </TextLink>
        </>
      }
      dataSet={{ testid: 'friend-profile-unavailable' }}
    />
  );
}

/** The identity block of another person's profile, in every state it can be in. */
export function FriendUserIdentity(props: {
  presence: FriendUserPresence;
  profile: FriendProfile;
  requestOutcome: FriendRequestOutcome | null;
  notice?: JSX.Element;
  onRetry: () => void;
}): JSX.Element {
  return (
    <Switch
      fallback={
        <>
          <FriendProfileHeader profile={props.profile} />
          <FriendRequestFeedbackView outcome={props.requestOutcome} />
          {props.notice}
        </>
      }
    >
      <Match when={props.presence === 'loading'}>
        <Skeleton size="xl" shape="circle" />
        <Skeleton width="40%" height="title" />
      </Match>
      <Match when={props.presence === 'unreachable'}>
        <ErrorState
          variant="compact"
          title={<Trans>This profile could not be loaded</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: props.onRetry }}
          dataSet={{ testid: 'friend-profile-load-error' }}
        />
      </Match>
      <Match
        when={props.presence === 'unavailable' || props.presence === 'deleted'}
      >
        <UnavailableProfileState presence={props.presence} />
      </Match>
    </Switch>
  );
}

/** Add / accept / cancel / unblock, spanning the identity column. */
export function FriendUserIdentityActions(props: {
  profile: FriendProfile;
  status: FriendshipStatus;
  mutations: FriendActionMutations;
  addFailureCode: string | null;
  onChanged: () => void;
}): JSX.Element {
  return (
    <StackVertical self="stretch">
      <FriendActionPillsForStatus
        status={props.status}
        mutations={props.mutations}
        addFailureCode={() => props.addFailureCode}
        onChanged={props.onChanged}
        username={props.profile.username}
      />
    </StackVertical>
  );
}
