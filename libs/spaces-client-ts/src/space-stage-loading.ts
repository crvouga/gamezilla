export type SpaceStageLoadingFacts = {
  readonly live: boolean;
  readonly online: boolean;
  readonly hostConnection: 'ready' | 'loading' | 'offline' | 'host-offline';
  readonly menuKept: boolean;
  readonly roomSynced: boolean;
  readonly roomEverSynced: boolean;
};

/**
 * Whether the space's stage still waits on what to show. Until the room has
 * reported which game is chosen, the host's stage would draw the game picker
 * and then swap to the chosen game's menu, so it waits instead, under the
 * space's own rows. A device that is offline, or a host that is away, shows
 * what it has.
 */
export function spaceStageLoading(facts: SpaceStageLoadingFacts): boolean {
  if (!facts.live) return true;
  if (!facts.online || facts.hostConnection === 'host-offline') return false;
  const awaitingRoom = !(facts.roomSynced || facts.roomEverSynced);
  if (awaitingRoom) return true;
  return facts.hostConnection === 'loading' && !facts.menuKept;
}
