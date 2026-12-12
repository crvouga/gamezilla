const AWAY_PREFIX = 'away:';
const LOBBY_PREFIX = 'lobby:';

export type SpaceClientPlace = 'viewing' | 'hosting-from-lobby' | 'lobby';

const PREFIX: Record<SpaceClientPlace, string> = {
  viewing: '',
  'hosting-from-lobby': AWAY_PREFIX,
  lobby: LOBBY_PREFIX,
};

export function spacePresenceClientId(
  sessionClientId: string,
  place: SpaceClientPlace
): string {
  return `${PREFIX[place]}${sessionClientId}`;
}

/** The device behind a presence id, as device control records it. */
export function spaceDeviceClientId(presenceClientId: string): string {
  return presenceClientId.startsWith(AWAY_PREFIX)
    ? presenceClientId.slice(AWAY_PREFIX.length)
    : presenceClientId;
}

export function isViewingSpaceClient(clientId: string): boolean {
  return (
    !clientId.startsWith(AWAY_PREFIX) && !clientId.startsWith(LOBBY_PREFIX)
  );
}

export function isPresentSpaceClient(clientId: string): boolean {
  return !clientId.startsWith(LOBBY_PREFIX);
}
