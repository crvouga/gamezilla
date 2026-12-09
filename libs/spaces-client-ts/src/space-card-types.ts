export type SpaceCardQuickActions = {
  readonly onStop?: ((spaceId: string) => void) | undefined;
  readonly onLeave?: ((spaceId: string) => void) | undefined;
  readonly onRename?: ((spaceId: string) => void) | undefined;
  readonly onCopyLink?: ((spaceId: string) => Promise<void> | void) | undefined;
};

export type SpaceCardDetailsData = {
  readonly spaceId: string;
  readonly title: string;
  readonly gameTitle?: string | null | undefined;
  readonly startedAt?: string | null | undefined;
  readonly canStop?: boolean | undefined;
  readonly canLeave?: boolean | undefined;
  readonly canRename?: boolean | undefined;
};

export function nonEmptyCardFact(
  value: string | null | undefined
): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function hasSpaceCardFacts(space: SpaceCardDetailsData): boolean {
  return (
    nonEmptyCardFact(space.gameTitle) !== null ||
    nonEmptyCardFact(space.startedAt) !== null
  );
}
