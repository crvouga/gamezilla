export function resolveSpaceMemberId(accountId: string): string {
  return accountId;
}

export function spaceUserEntityId(spaceId: string, userId: string): string {
  return `${spaceId}:${userId}`;
}

export function spaceOpenSessionEntityId(
  deviceId: string,
  spaceId: string
): string {
  return `${deviceId}:${spaceId}`;
}
