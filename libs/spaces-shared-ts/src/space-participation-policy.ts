import { resolveSpaceMemberId } from './participation-ids';
import type { SpaceVisibility } from './space-visibility';
import type { SpacesError } from './spaces-errors';

export type SpaceAccessDecision =
  | {
      readonly allowed: true;
      readonly reason: 'open' | 'space_user' | 'host' | 'already' | 'friend';
    }
  | { readonly allowed: false; readonly code: SpacesError['code'] };

export type SpaceAccessInput = {
  readonly visibility: SpaceVisibility;
  readonly hostId: string;
  readonly hostAccountId: string | null;
  readonly hostMemberId: string;
  readonly viewerAccountId: string | null;
  readonly viewerDeviceId: string;
  readonly viewerMemberId: string;
  readonly hasSpaceUser: boolean;
  readonly isFriendOfHost: boolean;
};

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

function decideJoinVisibility(input: SpaceAccessInput): SpaceAccessDecision {
  if (input.visibility === 'public') {
    return { allowed: true, reason: 'open' };
  }
  if (input.hasSpaceUser) {
    return { allowed: true, reason: 'space_user' };
  }
  if (input.isFriendOfHost) {
    return { allowed: true, reason: 'friend' };
  }
  return { allowed: false, code: 'SPACE_VISIBILITY_DENIED' };
}

export function decideJoin(input: SpaceAccessInput): SpaceAccessDecision {
  if (
    isSpaceHostActor({
      hostId: input.hostId,
      hostMemberId: input.hostMemberId,
      hostAccountId: input.hostAccountId,
      memberId: input.viewerMemberId,
      accountId: input.viewerAccountId,
      deviceId: input.viewerDeviceId,
    })
  ) {
    return { allowed: true, reason: 'host' };
  }
  if (input.hasSpaceUser) {
    return { allowed: true, reason: 'already' };
  }
  return decideJoinVisibility(input);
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

/**
 * A space's stop time lives in `stopped_at`, and is still written to the
 * `ended_at` column it was renamed from (see `tables.ts`). A row an older
 * writer touched can hold only `ended_at`, so a read treats a space as
 * stopped when either is set, and never trusts `stopped_at` alone.
 */

type RowStopped = {
  readonly stopped_at?: string | null | undefined;
  readonly ended_at?: string | null | undefined;
};

/** When the space stopped, or null while it is open. */
export function spaceStoppedAt(
  row: RowStopped | null | undefined
): string | null {
  return row?.stopped_at ?? row?.ended_at ?? null;
}

export function isSpaceStopped(row: RowStopped | null | undefined): boolean {
  return spaceStoppedAt(row) !== null;
}

/** The same for a row read untyped (a topic map's `spaces` row). */
export function isSpaceRowStopped(
  row: Readonly<Record<string, unknown>>
): boolean {
  return row['stopped_at'] != null || row['ended_at'] != null;
}
