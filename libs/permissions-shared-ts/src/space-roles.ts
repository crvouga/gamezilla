import type { AppRole, SpacePresenceRole } from './permission-catalog';
import { PERMISSION, ROLE } from './permission-catalog';

export function resolveSpaceRoles(
  role: SpacePresenceRole | null
): readonly AppRole[] {
  if (role === 'host') return [ROLE.spaceHost];
  if (role === 'guest') return [ROLE.spaceMember];
  return [];
}

export function spaceRoomAdmits(grants: readonly string[]): boolean {
  return (
    grants.includes(PERMISSION.spacesParticipate) ||
    grants.includes(PERMISSION.spacesJoin)
  );
}

export function matchRoomAdmits(grants: readonly string[]): boolean {
  return grants.includes(PERMISSION.gameMultiplayerWatch);
}
