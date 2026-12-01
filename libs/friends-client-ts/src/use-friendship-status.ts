import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { canonicalUserPair } from '@libs/friends-shared-ts/canonical-pair';
import type { FriendshipStatus } from '@libs/friends-shared-ts/friends-types';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';

type StatusRow = { readonly status: FriendshipStatus };

function noneStatusSql(): Sql<StatusRow> {
  return sql<StatusRow>`SELECT 'none' AS status`;
}

function friendshipStatusSql(
  myId: string,
  targetUserId: string
): Sql<StatusRow> {
  if (myId.length === 0 || targetUserId.length === 0 || myId === targetUserId) {
    return noneStatusSql();
  }
  const { userLow, userHigh } = canonicalUserPair(myId, targetUserId);
  return sql<StatusRow>`
    SELECT CASE
      WHEN EXISTS (
        SELECT blocker_id
        FROM friends_blocks
        WHERE blocker_id = ${myId}
          AND blocked_id = ${targetUserId}
          AND deleted_at IS NULL
      ) THEN 'blocked_by_me'
      WHEN EXISTS (
        SELECT user_low
        FROM friends_friendships
        WHERE user_low = ${userLow}
          AND user_high = ${userHigh}
          AND deleted_at IS NULL
      ) THEN 'friends'
      WHEN EXISTS (
        SELECT from_user_id
        FROM friends_requests
        WHERE from_user_id = ${myId}
          AND to_user_id = ${targetUserId}
          AND status = 'pending'
          AND deleted_at IS NULL
      ) THEN 'pending_outgoing'
      WHEN EXISTS (
        SELECT from_user_id
        FROM friends_requests
        WHERE from_user_id = ${targetUserId}
          AND to_user_id = ${myId}
          AND status = 'pending'
          AND deleted_at IS NULL
      ) THEN 'pending_incoming'
      ELSE 'none'
    END AS status
  `;
}

export function useFriendshipStatus(
  targetUserId: Accessor<string>
): Accessor<FriendshipStatus | null> {
  const { paintReady } = useSyncEngine();
  const myId = useMyId();
  const enabled = createMemo(() => {
    const target = targetUserId();
    return (
      paintReady() &&
      myId().length > 0 &&
      target.length > 0 &&
      myId() !== target
    );
  });
  const { rows, isLoading } = createQuery(() =>
    enabled() ? friendshipStatusSql(myId(), targetUserId()) : noneStatusSql()
  );
  return createMemo(() => {
    if (!paintReady()) return null;
    if (!enabled()) return 'none';
    if (isLoading()) return null;
    return rows()[0]?.status ?? 'none';
  });
}
