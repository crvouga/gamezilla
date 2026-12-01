import type { FriendActionMutations } from '@libs/friends-shared-ts/friend-action-types';
import {
  FRIENDS_BLOCKED,
  FRIENDS_COOLDOWN,
  FRIENDS_REQUEST_EXISTS,
} from '@libs/friends-shared-ts/friends-mutation-codes';
import type { FriendshipStatus } from '@libs/friends-shared-ts/friends-types';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Sounds } from '@pkgs/sounds-shared-ts/sound-id';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { CheckIcon, UserPlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { type Accessor, Show } from 'solid-js';
import {
  AcceptDeclinePills,
  SingleActionPill,
} from './friend-action-pill-buttons';

const STATUS_ICON_SIZE = 'sm';

type WrapMutation = (fn: () => Promise<void>) => () => Promise<void>;

type RelationshipIntent = 'neutral' | 'success';

function RelationshipStatus(props: {
  readonly label: JSX.Element;
  readonly intent: RelationshipIntent;
  readonly testId?: string | undefined;
}): JSX.Element {
  return (
    <StackHorizontal align="center" gap="xs" testId={props.testId}>
      <Show when={props.intent === 'success'}>
        <CheckIcon size={STATUS_ICON_SIZE} tone="success" />
      </Show>
      <Text
        variant="label"
        tone={props.intent === 'success' ? 'success' : 'secondary'}
        lines={1}
      >
        {props.label}
      </Text>
    </StackHorizontal>
  );
}

function renderBlockedByThem(): JSX.Element {
  return (
    <RelationshipStatus label={<Trans>Unavailable</Trans>} intent="neutral" />
  );
}

function renderBlockedByMe(
  wrap: WrapMutation,
  mutations: FriendActionMutations,
  username: string | undefined,
  compact: boolean
): JSX.Element {
  const { t } = useLingui();
  return (
    <SingleActionPill
      compact={compact}
      operation={wrap(mutations.unblock)}
      idle={<Trans>Unblock</Trans>}
      loading={t`Unblocking…`}
      success={t`Unblocked`}
      error={t`Couldn't unblock`}
      {...(username !== undefined && username.length > 0
        ? { testID: Handles.friendUnblock(username) }
        : {})}
    />
  );
}

function renderPendingIncoming(
  wrap: WrapMutation,
  mutations: FriendActionMutations,
  username: string | undefined,
  compact: boolean
): JSX.Element {
  return (
    <AcceptDeclinePills
      compact={compact}
      onAccept={wrap(mutations.confirmRequest)}
      onDecline={wrap(mutations.deleteRequest)}
      {...(username !== undefined && username.length > 0
        ? {
            acceptTestID: Handles.friendConfirm(username),
            declineTestID: Handles.friendDecline(username),
          }
        : {})}
    />
  );
}

/**
 * "Request sent": a request that is out, as a status tag in the info wash,
 * so it reads as a fact rather than a disabled control. A list row shows it
 * under the person's name ({@link FriendRequestSentTag}); a profile shows
 * it over "Cancel request".
 */
export function FriendRequestSentTag(): JSX.Element {
  return <Badge label={<Trans>Request sent</Trans>} intent="info" />;
}

/**
 * "Asked you": they asked the person to be friends, as the same info tag
 * under their name as "Request sent", so a row's Accept / Decline says what
 * it answers. Short, so it fits beside both pills on a phone.
 */
export function FriendRequestReceivedTag(): JSX.Element {
  return <Badge label={<Trans>Asked you</Trans>} intent="info" />;
}

function renderPendingOutgoing(
  wrap: WrapMutation,
  mutations: FriendActionMutations,
  username: string | undefined,
  compact: boolean
): JSX.Element {
  const { t } = useLingui();
  const named = username !== undefined && username.length > 0;
  const cancel = (
    <SingleActionPill
      compact={compact}
      operation={wrap(mutations.cancelRequest)}
      idle={<Trans>Cancel request</Trans>}
      loading={t`Cancelling…`}
      success={t`Cancelled`}
      error={t`Couldn't cancel`}
      variant="outline"
      {...(named ? { testID: Handles.friendCancel(username) } : {})}
    />
  );
  return compact ? (
    cancel
  ) : (
    <StackVertical align="center" gap="sm" self="stretch">
      <FriendRequestSentTag />
      <StackVertical self="stretch">{cancel}</StackVertical>
    </StackVertical>
  );
}

function renderFriends(username: string | undefined): JSX.Element {
  return (
    <RelationshipStatus
      label={<Trans>Friends</Trans>}
      intent="success"
      testId={
        username !== undefined && username.length > 0
          ? Handles.friendStatusFriends(username)
          : undefined
      }
    />
  );
}

function useSendFailureLabel(): (code: string | null) => string {
  const { t } = useLingui();
  return (code) => {
    if (code === FRIENDS_COOLDOWN) return t`Try again later`;
    if (code === FRIENDS_BLOCKED) return t`Unavailable`;
    if (code === FRIENDS_REQUEST_EXISTS) return t`They already asked you`;
    return t`Couldn't send`;
  };
}

function renderNone(
  wrap: WrapMutation,
  mutations: FriendActionMutations,
  addFailureCode: Accessor<string | null>,
  row: { readonly username: string | undefined; readonly compact: boolean }
): JSX.Element {
  const { username, compact } = row;
  const { t } = useLingui();
  const sendFailureLabel = useSendFailureLabel();
  return (
    <StackVertical gap="xs">
      <SingleActionPill
        compact={compact}
        icon={UserPlusIcon}
        operation={wrap(mutations.addFriend)}
        idle={<Trans>Add friend</Trans>}
        loading={t`Sending…`}
        success={t`Sent`}
        error={sendFailureLabel(addFailureCode())}
        sounds={{
          success: Sounds.social.friendRequestReceived,
          error: Sounds.feedback.error,
        }}
        {...(username !== undefined && username.length > 0
          ? { testID: Handles.friendAdd(username) }
          : {})}
      />
    </StackVertical>
  );
}

export function renderFriendActionPillsForStatus({
  status,
  mutations,
  addFailureCode,
  wrap,
  username,
  compact,
}: {
  status: FriendshipStatus;
  mutations: FriendActionMutations;
  addFailureCode: Accessor<string | null>;
  wrap: WrapMutation;
  username?: string | undefined;
  compact: boolean;
}): JSX.Element {
  switch (status) {
    case 'blocked_by_them':
      return renderBlockedByThem();
    case 'blocked_by_me':
      return renderBlockedByMe(wrap, mutations, username, compact);
    case 'pending_incoming':
      return renderPendingIncoming(wrap, mutations, username, compact);
    case 'pending_outgoing':
      return renderPendingOutgoing(wrap, mutations, username, compact);
    case 'friends':
      return renderFriends(username);
    default:
      return renderNone(wrap, mutations, addFailureCode, { username, compact });
  }
}
