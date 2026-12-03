import { ROOM_PRESENCE_IDENTITY, ROOM_SCHEDULER_IDENTITY } from './builtin';

export const ROOM_SERVICE_GRANT = 'room.service';
export const ROOM_SERVICE_IDENTITY = 'room-service';

const RESERVED_ROOM_IDENTITIES: ReadonlySet<string> = new Set([
  ROOM_SCHEDULER_IDENTITY,
  ROOM_PRESENCE_IDENTITY,
  ROOM_SERVICE_IDENTITY,
]);

export function isReservedRoomIdentity(identity: string): boolean {
  return RESERVED_ROOM_IDENTITIES.has(identity);
}

export function withoutServiceGrant(
  grants: readonly string[]
): readonly string[] {
  return grants.includes(ROOM_SERVICE_GRANT)
    ? grants.filter((grant) => grant !== ROOM_SERVICE_GRANT)
    : grants;
}
