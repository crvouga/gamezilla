export type SpaceStageLoadingFacts = {
  readonly live: boolean;
  readonly online: boolean;
  readonly roomHydrated: boolean;
  readonly hasSyncedState: boolean;
  readonly browseReady: boolean;
};

export function spaceStageLoading(facts: SpaceStageLoadingFacts): boolean {
  if (!facts.live || !facts.roomHydrated || !facts.browseReady) return true;
  // Local history can end before the host's game choice. An online room
  // can first be displayed once it has caught up to the server.
  return facts.online && !facts.hasSyncedState;
}
