import type { FriendActionMutations } from '@libs/friends-shared-ts/friend-action-types';
import type { FriendshipStatus } from '@libs/friends-shared-ts/friends-types';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo } from 'solid-js';
import { renderFriendActionPillsForStatus } from './friend-action-status-renderers';

export function FriendActionPillsForStatus(props: {
  status: FriendshipStatus;
  mutations: FriendActionMutations;
  addFailureCode: Accessor<string | null>;
  onChanged?: (() => void) | undefined;
  username?: string | undefined;
  /** A list row's trailing control rather than the profile's actions. */
  compact?: boolean | undefined;
}): JSX.Element {
  const wrap = (fn: () => Promise<void>) => async () => {
    await fn();
    props.onChanged?.();
  };

  const view = createMemo(() => {
    const status = props.status;
    const pills = renderFriendActionPillsForStatus({
      status,
      mutations: props.mutations,
      addFailureCode: props.addFailureCode,
      wrap,
      username: props.username,
      compact: props.compact === true,
    });
    if (status === 'blocked_by_them') {
      return <StackVertical self="stretch">{pills}</StackVertical>;
    }
    return pills;
  });

  return <>{view()}</>;
}
