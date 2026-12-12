import { resolveSpaceMemberId } from './participation-ids';

export type PresenceRole = 'host' | 'guest';

export function resolveMemberId(accountId: string): string {
  return resolveSpaceMemberId(accountId);
}

export function isHostMember(args: {
  readonly hostMemberId: string;
  readonly memberId: string;
}): boolean {
  const host = args.hostMemberId ?? '';
  const member = args.memberId ?? '';
  return host.length > 0 && member.length > 0 && host === member;
}

function nonEmptyEqual(a: string, b: string): boolean {
  return a.length > 0 && b.length > 0 && a === b;
}

export function isSpaceHostActor(args: {
  readonly hostId: string;
  readonly hostMemberId: string;
  readonly hostAccountId: string | null;
  readonly memberId: string;
  readonly accountId: string | null;
  readonly deviceId: string;
}): boolean {
  if (
    isHostMember({
      hostMemberId: args.hostMemberId,
      memberId: args.memberId,
    })
  ) {
    return true;
  }
  if (nonEmptyEqual(args.hostId ?? '', args.deviceId ?? '')) {
    return true;
  }
  return nonEmptyEqual(args.hostAccountId ?? '', args.accountId ?? '');
}

export function resolvePresenceRole(args: {
  readonly hostMemberId: string;
  readonly memberId: string;
}): PresenceRole {
  return isHostMember(args) ? 'host' : 'guest';
}

export function resolveRoomActorId(accountId: string): string {
  return resolveMemberId(accountId);
}

type RowStopped = {
  readonly stopped_at?: string | null | undefined;
  readonly ended_at?: string | null | undefined;
};

export function spaceStoppedAt(
  row: RowStopped | null | undefined
): string | null {
  return row?.stopped_at ?? row?.ended_at ?? null;
}

export function isSpaceStopped(row: RowStopped | null | undefined): boolean {
  return spaceStoppedAt(row) !== null;
}

export function isSpaceRowStopped(
  row: Readonly<Record<string, unknown>>
): boolean {
  return row['stopped_at'] != null || row['ended_at'] != null;
}
