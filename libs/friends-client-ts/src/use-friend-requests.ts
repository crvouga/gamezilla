import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type {
  FriendRequest,
  FriendRequestStatus,
} from '@libs/friends-shared-ts/friends-types';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';

type FriendRequestRow = {
  readonly id: string;
  readonly from_user_id: string;
  readonly to_user_id: string;
  readonly status: string;
  readonly message: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly responded_at: string | null;
};

function emptyRequestsSql(): Sql<FriendRequestRow> {
  return sql<FriendRequestRow>`
    SELECT
      CAST(NULL AS TEXT) AS id,
      CAST(NULL AS TEXT) AS from_user_id,
      CAST(NULL AS TEXT) AS to_user_id,
      CAST(NULL AS TEXT) AS status,
      CAST(NULL AS TEXT) AS message,
      CAST(NULL AS TEXT) AS created_at,
      CAST(NULL AS TEXT) AS updated_at,
      CAST(NULL AS TEXT) AS responded_at
    WHERE false
  `;
}

function pendingIncomingSql(
  myId: string,
  enabled: boolean
): Sql<FriendRequestRow> {
  if (!enabled) return emptyRequestsSql();
  return sql<FriendRequestRow>`
    SELECT 
      id, 
      from_user_id, 
      to_user_id, 
      status, 
      message, 
      created_at, 
      updated_at, 
      responded_at
    FROM friends_requests
    WHERE to_user_id = ${myId} AND status = 'pending'
      AND deleted_at IS NULL
    ORDER BY created_at DESC
  `;
}

function pendingOutgoingSql(
  myId: string,
  enabled: boolean
): Sql<FriendRequestRow> {
  if (!enabled) return emptyRequestsSql();
  return sql<FriendRequestRow>`
    SELECT 
      id, 
      from_user_id, 
      to_user_id, 
      status, 
      message, 
      created_at, 
      updated_at, 
      responded_at
    FROM friends_requests
    WHERE from_user_id = ${myId} AND status = 'pending'
      AND deleted_at IS NULL
    ORDER BY created_at DESC
  `;
}

const REQUEST_STATUSES: readonly FriendRequestStatus[] = [
  'pending',
  'accepted',
  'declined',
  'cancelled',
];

function requestStatusOf(value: string): FriendRequestStatus {
  const status = REQUEST_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw new Error(`unknown friend request status: ${value}`);
  }
  return status;
}

function mapRequestRow(row: FriendRequestRow): FriendRequest {
  return {
    id: row.id,
    fromUserId: row.from_user_id,
    toUserId: row.to_user_id,
    status: requestStatusOf(row.status),
    message: row.message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    respondedAt: row.responded_at,
  };
}

function usePendingRequests(
  sqlFor: (myId: string, enabled: boolean) => Sql<FriendRequestRow>
): {
  readonly requests: Accessor<readonly FriendRequest[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const { paintReady } = useSyncEngine();
  const myId = useMyId();
  const enabled = createMemo(() => paintReady() && myId().length > 0);
  const { rows, isLoading } = createQuery(() => sqlFor(myId(), enabled()));
  const requests = createMemo(() => {
    if (!paintReady()) return [];
    return rows().map(mapRequestRow);
  });
  const loading = createMemo(() => {
    if (!paintReady()) return true;
    return myId().length === 0 ? false : isLoading();
  });
  return { requests, isLoading: loading };
}

export function useIncomingFriendRequests(): {
  readonly requests: Accessor<readonly FriendRequest[]>;
  readonly isLoading: Accessor<boolean>;
} {
  return usePendingRequests(pendingIncomingSql);
}

export function useOutgoingFriendRequests(): {
  readonly requests: Accessor<readonly FriendRequest[]>;
  readonly isLoading: Accessor<boolean>;
} {
  return usePendingRequests(pendingOutgoingSql);
}

export function useFriendRequests(): {
  readonly incoming: Accessor<readonly FriendRequest[]>;
  readonly outgoing: Accessor<readonly FriendRequest[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const incomingState = useIncomingFriendRequests();
  const outgoingState = useOutgoingFriendRequests();
  const isLoading = createMemo(
    () => incomingState.isLoading() || outgoingState.isLoading()
  );
  return {
    incoming: incomingState.requests,
    outgoing: outgoingState.requests,
    isLoading,
  };
}
