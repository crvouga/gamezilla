export type SpaceStageLoadingFacts = {
  readonly live: boolean;
  readonly online: boolean;
  readonly roomHydrated: boolean;
  readonly roomCurrent: boolean;
  readonly hasSyncedState: boolean;
  readonly startedHere: boolean;
  readonly browseReady: boolean;
};

export function spaceStageLoading(facts: SpaceStageLoadingFacts): boolean {
  if (facts.startedHere) return false;
  if (!facts.live || !facts.roomHydrated || !facts.browseReady) return true;
  if (!facts.online) return false;
  return !facts.hasSyncedState || !facts.roomCurrent;
}
