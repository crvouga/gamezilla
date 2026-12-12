import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type {
  SpaceJoinLocalRow,
  SpaceJoinSnapshot,
} from '@libs/spaces-shared-ts/resolve-space-join-snapshot';
import { resolveSpaceJoinSnapshot } from '@libs/spaces-shared-ts/resolve-space-join-snapshot';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';
import { useSpacePresence } from './public-use-space-presence';
import { useIsFriendOfHostLocal } from './use-is-friend-of-host-local';
import { useHasSpaceUserLocal } from './use-space-join-access-flags';

export function useSpaceJoinSnapshot(
  spaceId: string | Accessor<string>,
  linkAnswered: Accessor<boolean>
): Accessor<SpaceJoinSnapshot> {
  const engine = useSyncEngine();
  const resolveId = (): string =>
    typeof spaceId === 'string' ? spaceId : spaceId();
  const viewerMemberId = useMyId();
  const presence = useSpacePresence(spaceId);
  const query = createQuery(
    () => sql<SpaceJoinLocalRow>`
      SELECT host_id, host_member_id, host_account_id,
        COALESCE(stopped_at, ended_at) AS stopped_at, visibility,
        deleted_at
      FROM spaces
      WHERE id = ${resolveId()}
    `
  );
  const row = createMemo(() => query.rows()[0] ?? null);
  const hostAccountId = createMemo(() => row()?.host_account_id ?? null);
  const hostMemberId = createMemo(() => row()?.host_member_id ?? null);
  const hasSpaceUser = useHasSpaceUserLocal(spaceId, viewerMemberId);
  const isFriendOfHost = useIsFriendOfHostLocal(
    hostAccountId,
    hostMemberId,
    viewerMemberId
  );
  const mayJoin = useCan(PERMISSION.spacesJoin, () => {
    const current = presence();
    return {
      spacePresence: current.status === 'loading' ? null : current.role,
      spaceAdmission: {
        visibility: row()?.visibility ?? 'private',
        listed: hasSpaceUser.has(),
        friendOfHost: isFriendOfHost.isFriend(),
      },
    };
  });

  return createMemo(() =>
    resolveSpaceJoinSnapshot({
      enabled: resolveId().length > 0,
      rowLoading:
        query.isLoading() ||
        hasSpaceUser.isLoading() ||
        isFriendOfHost.isLoading(),
      row: row(),
      linkAnswered: linkAnswered(),
      online: engine.status().online,
      mayJoin: mayJoin(),
    })
  );
}
