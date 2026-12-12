import type { SpacePresenceRole } from './permission-catalog';

export type SpaceAdmission = {
  readonly visibility: string;
  readonly listed: boolean;
  readonly friendOfHost: boolean;
};

export type AccessScope = {
  readonly spacePresence?: SpacePresenceRole | null;
  readonly spaceAdmission?: SpaceAdmission;
  readonly puzzleOwnerId?: string;
  readonly puzzlePlayerId?: string;
  readonly gameSessionCreatorId?: string;
};
