const AWAY_PREFIX = 'away:';

export function spacePresenceClientId(
  sessionClientId: string,
  viewing: boolean
): string {
  return viewing ? sessionClientId : `${AWAY_PREFIX}${sessionClientId}`;
}

export function isViewingSpaceClient(clientId: string): boolean {
  return !clientId.startsWith(AWAY_PREFIX);
}
