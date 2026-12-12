import type { SpacePresenceRole } from './permission-catalog';

export type AccessScope = {
  readonly spacePresence?: SpacePresenceRole | null;
  readonly puzzleOwnerId?: string;
  readonly puzzlePlayerId?: string;
  readonly gameSessionCreatorId?: string;
};
