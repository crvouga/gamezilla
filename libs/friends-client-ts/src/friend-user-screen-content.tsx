import type { FriendActionMutations } from '@libs/friends-shared-ts/friend-action-types';
import type {
  FriendProfile,
  FriendshipStatus,
} from '@libs/friends-shared-ts/friends-types';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { ProfileArt } from '@pkgs/ui-root-client-ts/illustration';

import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import { FriendActionPillsForStatus } from './friend-action-pills-by-status';

export type FriendUserPresence =
  | 'loading'
  | 'unreachable'
  | 'unavailable'
  | 'deleted'
  | 'shown';

/** The whole screen while there is no person to show, and why. */
export function FriendUserPlaceholder(props: {
  readonly presence: Exclude<FriendUserPresence, 'shown'>;
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.presence === 'loading'}>
        <LoadingState />
      </Match>
      <Match when={props.presence === 'unreachable'}>
        <ErrorState
          icon={WifiOffIcon}
          title={<Trans>This profile could not be loaded</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: props.onRetry }}
          dataSet={{ testid: 'friend-profile-load-error' }}
        />
      </Match>
      <Match
        when={props.presence === 'unavailable' || props.presence === 'deleted'}
      >
        <EmptyState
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
        username={storedText(props.profile.username)}
      />
    </StackVertical>
  );
}
