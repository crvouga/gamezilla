import type { SpacePresenceRole } from './permission-catalog';

export type PersonRelation = 'self' | 'friend' | 'other' | 'blocked';

export type AudienceLevel = 'everyone' | 'friends' | 'nobody';

export const PROFILE_SECTIONS = [
  'profile',
  'activity',
  'friends',
  'matches',
  'stats',
  'presence',
] as const;

export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

export type PersonScope = {
  readonly relation: PersonRelation;
  readonly friendInCommon?: boolean;
  readonly accountPrivate?: boolean;
  readonly friendRequestsFrom?: 'everyone' | 'friends_of_friends' | 'nobody';
  readonly spaceInvitesFrom?: AudienceLevel;
  readonly sections?: Readonly<Partial<Record<ProfileSection, AudienceLevel>>>;
};

export type FriendRequestScope = {
  readonly fromUserId: string;
  readonly toUserId: string;
};

export type AccessScope = {
  readonly spacePresence?: SpacePresenceRole | null;
  readonly puzzleOwnerId?: string;
  readonly puzzlePlayerId?: string;
  readonly activityAuthorId?: string;
  readonly friendRequest?: FriendRequestScope;
  readonly person?: PersonScope;
  readonly gameSessionCreatorId?: string;
};
