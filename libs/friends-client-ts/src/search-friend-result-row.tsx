import type { FriendshipStatus } from '@libs/friends-shared-ts/friends-types';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { UserSearchResult } from '@libs/user-search-shared-ts/user-search-types';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { FriendActionPills } from './friend-action-pills';
import {
  FriendRequestReceivedTag,
  FriendRequestSentTag,
} from './friend-action-status-renderers';
import { FriendUserRow } from './friend-user-row';
import { useFriendRequestIdsForUser } from './use-friend-request-ids';
import { useFriendshipStatus } from './use-friendship-status';

function requestTag(status: FriendshipStatus | null): JSX.Element | undefined {
  if (status === 'pending_outgoing') return <FriendRequestSentTag />;
  if (status === 'pending_incoming') return <FriendRequestReceivedTag />;
  return undefined;
}

/**
 * Fills search's result-row slot: the person, a request either way as a tag
 * under their name, and the row's controls at its end.
 */
export function SearchFriendResultRow(props: {
  readonly user: UserSearchResult;
  /** What was typed: the part of the name after it is emphasised. */
  readonly query: string;
}): JSX.Element {
  const router = useRouter();
  const userId = () => props.user.userId;
  const status = useFriendshipStatus(userId);
  const requestIds = useFriendRequestIdsForUser(userId);

  return (
    <FriendUserRow
      profile={props.user}
      highlight={props.query}
      subtitle={requestTag(status())}
      pressTestID={Handles.searchUserResultOpen(
        storedText(props.user.username)
      )}
      onPress={() =>
        router.push({
          pathname: '/profile/user/[userId]',
          params: {
            userId: props.user.userId,
            username: storedText(props.user.username),
            avatarConfig: props.user.avatarConfig ?? '',
          },
        })
      }
      trailing={
        <Show when={status()} keyed>
          {(known) => (
            <FriendActionPills
              userId={props.user.userId}
              username={storedText(props.user.username)}
              status={known}
              incomingRequestId={requestIds.incomingRequestId()}
              outgoingRequestId={requestIds.outgoingRequestId()}
            />
          )}
        </Show>
      }
    />
  );
}
