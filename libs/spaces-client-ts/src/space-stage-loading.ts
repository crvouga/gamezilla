export type SpaceStageLoadingFacts = {
  readonly hasLocalRoomState: boolean;
  readonly live: boolean;
  readonly online: boolean;
  readonly hostConnection: 'ready' | 'loading' | 'offline' | 'host-offline';
  readonly menuKept: boolean;
  readonly roomSynced: boolean;
  readonly roomEverSynced: boolean;
};

export function spaceStageLoading(facts: SpaceStageLoadingFacts): boolean {
  if (!facts.live) return true;
  if (!facts.online || facts.hostConnection === 'host-offline') return false;
  if (facts.hostConnection === 'ready' && facts.hasLocalRoomState) return false;
  const awaitingRoom = !(facts.roomSynced || facts.roomEverSynced);
  if (awaitingRoom) return true;
  return facts.hostConnection === 'loading' && !facts.menuKept;
}
