export const ROOM_GRANTS_HEADER = 'x-actor-grants';

export function encodeRoomGrants(grants: readonly string[]): string {
  for (const grant of grants) {
    if (grant.length === 0 || /[\s,]/.test(grant)) {
      throw new Error(`room grant must be a non-empty token: ${grant}`);
    }
  }
  return grants.join(',');
}

export function decodeRoomGrants(raw: string | null): readonly string[] {
  if (raw === null) return [];
  return raw
    .split(',')
    .map((grant) => grant.trim())
    .filter((grant) => grant.length > 0);
}
