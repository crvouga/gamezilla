export type SpaceStageLoadingFacts = {
  readonly live: boolean;
  readonly online: boolean;
  readonly roomHydrated: boolean;
  readonly hasSyncedState: boolean;
  readonly browseReady: boolean;
};

export function spaceStageLoading(facts: SpaceStageLoadingFacts): boolean {
  if (!facts.live || !facts.roomHydrated || !facts.browseReady) return true;
  return facts.online && !facts.hasSyncedState;
}
