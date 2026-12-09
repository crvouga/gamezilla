import { decideSpaceJoinAccess } from './decide-space-join-access';
import { isSpaceStopped } from './space-participation-policy';
import { parseSpaceVisibility } from './space-visibility';

export type SpaceJoinSnapshotStatus =
  | 'loading'
  | 'live'
  | 'stopped'
  | 'unavailable'
  | 'missing'
  | 'offline';

export type SpaceJoinSnapshot =
  | { readonly status: Exclude<SpaceJoinSnapshotStatus, 'loading'> }
  | {
      readonly status: 'loading';
      readonly waitingFor: 'row';
      readonly hasRow: boolean;
    }
  | { readonly status: 'loading'; readonly waitingFor: 'link' };

export type SpaceJoinLocalRow = {
  readonly host_id: string | null;
  readonly host_member_id: string | null;
  readonly host_account_id: string | null;
  readonly stopped_at?: string | null;
  readonly ended_at?: string | null;
  readonly visibility: string | null;
  readonly deleted_at?: string | null;
};

export type ResolveSpaceJoinSnapshotInput = {
  readonly enabled: boolean;
  readonly rowLoading: boolean;
  readonly row: SpaceJoinLocalRow | null;
  readonly linkAnswered: boolean;
  readonly online: boolean;
  readonly hasSpaceUser: boolean;
  readonly isFriendOfHost: boolean;
  readonly viewerAccountId: string | null;
  readonly viewerMemberId: string;
  readonly viewerDeviceId: string;
};

function snapshotFromLiveRow(
  row: SpaceJoinLocalRow,
  input: ResolveSpaceJoinSnapshotInput
): SpaceJoinSnapshot {
  const hostId = row.host_id ?? '';
  const hostMemberId = row.host_member_id ?? row.host_account_id ?? hostId;
  const decision = decideSpaceJoinAccess({
    visibility: parseSpaceVisibility(row.visibility ?? 'private'),
    hostId,
    hostAccountId: row.host_account_id,
    hostMemberId,
    viewerAccountId: input.viewerAccountId,
    viewerDeviceId: input.viewerDeviceId,
    viewerMemberId: input.viewerMemberId,
    hasSpaceUser: input.hasSpaceUser,
    isFriendOfHost: input.isFriendOfHost,
  });
  return { status: decision.allowed ? 'live' : 'unavailable' };
}

function snapshotFromResolvedRow(
  row: SpaceJoinLocalRow,
  input: ResolveSpaceJoinSnapshotInput
): SpaceJoinSnapshot {
  if (row.host_id === null || row.host_id.length === 0) {
    return { status: 'unavailable' };
  }
  if (isSpaceStopped(row)) {
    return { status: 'stopped' };
  }
  return snapshotFromLiveRow(row, input);
}

export function resolveSpaceJoinSnapshot(
  input: ResolveSpaceJoinSnapshotInput
): SpaceJoinSnapshot {
  if (!input.enabled) {
    return { status: 'unavailable' };
  }
  if (input.rowLoading) {
    return { status: 'loading', waitingFor: 'row', hasRow: input.row !== null };
  }
  const row = input.row;
  const tombstoned =
    row !== null && row.deleted_at != null && row.deleted_at.length > 0;
  if (row !== null && !tombstoned) {
    return snapshotFromResolvedRow(row, input);
  }
  if (input.linkAnswered) return { status: 'missing' };
  if (!input.online) return { status: 'offline' };
  return { status: 'loading', waitingFor: 'link' };
}
