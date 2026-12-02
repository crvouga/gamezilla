export type FriendPresence = ReadonlyMap<string, boolean>;

export type PresenceChange = 'online' | 'offline' | null;

export type PresenceReading = {
  readonly connected: boolean;
  readonly presence: FriendPresence | undefined;
};

export type PresenceWatch = {
  readonly known: FriendPresence | undefined;
  readonly change: PresenceChange;
};

export function friendPresence(
  friendIds: readonly string[],
  liveIds: ReadonlySet<string>
): FriendPresence {
  return new Map(friendIds.map((id) => [id, liveIds.has(id)]));
}

export function presenceChange(
  before: FriendPresence,
  after: FriendPresence
): PresenceChange {
  let online = false;
  let offline = false;
  for (const [id, wasLive] of before) {
    const isLive = after.get(id);
    online ||= isLive === true && !wasLive;
    offline ||= isLive === false && wasLive;
  }
  if (online) return 'online';
  return offline ? 'offline' : null;
}

export function watchFriendPresence(
  known: FriendPresence | undefined,
  reading: PresenceReading
): PresenceWatch {
  if (!reading.connected) return { known: undefined, change: null };
  if (reading.presence === undefined) return { known, change: null };
  if (known === undefined) return { known: reading.presence, change: null };
  return {
    known: reading.presence,
    change: presenceChange(known, reading.presence),
  };
}
