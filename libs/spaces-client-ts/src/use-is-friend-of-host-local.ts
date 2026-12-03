import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

type IdLike = string | null | Accessor<string | null>;

function readId(id: IdLike): string | null {
  return typeof id === 'function' ? id() : id;
}

export type FriendOfHostLocalRead = {
  readonly isFriend: Accessor<boolean>;
  readonly isLoading: Accessor<boolean>;
};

export function useIsFriendOfHostLocal(
  hostAccountId: IdLike,
  hostMemberId: IdLike,
  viewerAccountId: IdLike
): FriendOfHostLocalRead {
  const enabled = createMemo(() => {
    const viewer = readId(viewerAccountId);
    const hostAccount = readId(hostAccountId);
    const hostMember = readId(hostMemberId);
    return (
      viewer !== null &&
      viewer.length > 0 &&
      ((hostAccount ?? '').length > 0 || (hostMember ?? '').length > 0)
    );
  });
  const query = createQuery(() => {
    const viewer = readId(viewerAccountId) ?? '';
    const hostAccount = readId(hostAccountId) ?? '';
    const hostMember = readId(hostMemberId) ?? '';
    return sql<{ readonly id: string }>`
      SELECT id
      FROM friends_friendships
      WHERE ${enabled()}
        AND deleted_at IS NULL
        AND (
          (
            user_low = ${viewer}
            AND (
              user_high = ${hostAccount}
              OR user_high = ${hostMember}
            )
          )
          OR (
            user_high = ${viewer}
            AND (
              user_low = ${hostAccount}
              OR user_low = ${hostMember}
            )
          )
        )
      LIMIT 1
    `;
  });
  return {
    isFriend: createMemo(() => enabled() && query.rows().length > 0),
    isLoading: query.isLoading,
  };
}
