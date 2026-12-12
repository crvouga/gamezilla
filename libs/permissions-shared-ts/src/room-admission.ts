import { PERMISSION } from './permission-catalog';

export function spaceRoomAdmits(grants: readonly string[]): boolean {
  return (
    grants.includes(PERMISSION.spacesParticipate) ||
    grants.includes(PERMISSION.spacesJoin)
  );
}

export function matchRoomAdmits(grants: readonly string[]): boolean {
  return grants.includes(PERMISSION.gameMultiplayerWatch);
}
