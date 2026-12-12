import type {
  PermissionPolicy,
  RoleSpec,
} from '@pkgs/permissions-shared-ts/policy';
import { definePolicy } from '@pkgs/permissions-shared-ts/policy';
import type { QuotaGrant } from '@pkgs/permissions-shared-ts/quota-window';
import type { ProfileSection } from './access-scope';
import type {
  AppLimit,
  AppPermission,
  AppPolicyKey,
  AppRole,
} from './permission-catalog';
import { ACTION, LIMIT, PERMISSION, ROLE } from './permission-catalog';

export const PERMISSION_POLICY_VERSION = '2026-11-26.1';

export const ADMIN_PERMISSIONS = [
  PERMISSION.adminAccess,
  PERMISSION.puzzlesManage,
  PERMISSION.observatoryView,
  PERMISSION.observatoryWatch,
  PERMISSION.syntheticPopulationView,
  PERMISSION.syntheticPopulationInspect,
  PERMISSION.syntheticPopulationConfigure,
  PERMISSION.syntheticPopulationControl,
  PERMISSION.syntheticPopulationReplay,
] as const;

const UNLIMITED: QuotaGrant = { limit: null, window: 'day' };

const ANONYMOUS_RATED: QuotaGrant = {
  limit: 20,
  window: 'day',
  resetBoundary: 'utcMidnight',
};

export const GUEST_MATCHED_GAMES_PER_DAY = 10;

export const MATCHED_GAMES_LEFT_SHOWN_AT = 3;

const ANONYMOUS_MATCHED: QuotaGrant = {
  limit: GUEST_MATCHED_GAMES_PER_DAY,
  window: 'day',
  resetBoundary: 'utcMidnight',
};

const ACCOUNT_ONLY: readonly AppPermission[] = [
  PERMISSION.adminAccess,
  PERMISSION.puzzlesManage,
  PERMISSION.friendsUse,
  PERMISSION.peopleSearch,
  PERMISSION.notificationsReceive,
  PERMISSION.profileDeleteAccount,
  PERMISSION.profileExportData,
  PERMISSION.billingSubscribe,
  PERMISSION.billingManage,
  PERMISSION.puzzlesCustomizeFeed,
  PERMISSION.profilePostActivity,
  PERMISSION.profileReact,
  PERMISSION.friendsSendRequest,
  PERMISSION.friendsCancelRequest,
  PERMISSION.friendsAnswerRequest,
];

const BILLING_OFFER: readonly AppPermission[] = [
  PERMISSION.billingView,
  PERMISSION.billingSubscribe,
  PERMISSION.billingManage,
];

const SIGN_UP_UNLOCK = {
  requires_account: { titleKey: 'unlock.account.title', ctaTarget: 'signup' },
} as const;
const PRIVACY_UNLOCK = {
  ...SIGN_UP_UNLOCK,
  requires_recent_proof: {
    titleKey: 'unlock.privacy.proof.title',
    bodyKey: 'unlock.privacy.proof.body',
    ctaTarget: 'signup',
  },
  requires_connection: {
    titleKey: 'unlock.privacy.connection.title',
    bodyKey: 'unlock.privacy.connection.body',
  },
} as const;

const MATCHMAKING_PERMISSIONS: readonly AppPermission[] = [
  PERMISSION.matchmakingUse,
  PERMISSION.matchmakingView,
  PERMISSION.matchmakingStop,
  PERMISSION.matchmakingChangeRange,
  PERMISSION.gameMultiplayerPlay,
  PERMISSION.gameMultiplayerResign,
];

const ACCOUNT_PERMISSIONS: readonly AppPermission[] = [
  PERMISSION.friendsUse,
  PERMISSION.peopleSearch,
  PERMISSION.notificationsReceive,
  PERMISSION.profileDeleteAccount,
  PERMISSION.profileExportData,
  PERMISSION.profilePostActivity,
  PERMISSION.profileReact,
  PERMISSION.billingManage,
  ...MATCHMAKING_PERMISSIONS,
  PERMISSION.puzzlesPlay,
  PERMISSION.puzzlesCustomizeFeed,
  PERMISSION.spacesStart,
  PERMISSION.spacesCreate,
  PERMISSION.spacesJoin,
];

const PROFILE_VIEWS = [
  PERMISSION.profileView,
  PERMISSION.profileViewActivity,
  PERMISSION.profileViewFriends,
  PERMISSION.profileViewMatches,
  PERMISSION.profileViewStats,
  PERMISSION.profileViewPresence,
] as const;

type AudienceRoles = {
  readonly section: ProfileSection;
  readonly view: AppPermission;
  readonly anyone: AppRole;
  readonly friend: AppRole;
};

const AUDIENCES: readonly AudienceRoles[] = [
  {
    section: 'profile',
    view: PERMISSION.profileView,
    anyone: ROLE.profileAudience,
    friend: ROLE.profileFriendAudience,
  },
  {
    section: 'activity',
    view: PERMISSION.profileViewActivity,
    anyone: ROLE.activityAudience,
    friend: ROLE.activityFriendAudience,
  },
  {
    section: 'friends',
    view: PERMISSION.profileViewFriends,
    anyone: ROLE.friendsAudience,
    friend: ROLE.friendsFriendAudience,
  },
  {
    section: 'matches',
    view: PERMISSION.profileViewMatches,
    anyone: ROLE.matchesAudience,
    friend: ROLE.matchesFriendAudience,
  },
  {
    section: 'stats',
    view: PERMISSION.profileViewStats,
    anyone: ROLE.statsAudience,
    friend: ROLE.statsFriendAudience,
  },
  {
    section: 'presence',
    view: PERMISSION.profileViewPresence,
    anyone: ROLE.presenceAudience,
    friend: ROLE.presenceFriendAudience,
  },
];

function audienceRoles(audience: AudienceRoles): readonly [string, Role][] {
  const level = `${audience.section}Audience`;
  return [
    [
      audience.anyone,
      {
        when: { relation: 'other', accountPrivate: false, [level]: 'everyone' },
        permissions: [audience.view],
      },
    ],
    [
      audience.friend,
      {
        when: { relation: 'friend', [level]: ['everyone', 'friends'] },
        permissions: [audience.view],
      },
    ],
  ];
}

type Role = RoleSpec<AppPolicyKey, AppLimit>;

const SOCIAL_ROLES: Readonly<Record<string, Role>> = {
  [ROLE.activityAuthor]: { permissions: [PERMISSION.profileDeleteActivity] },
  [ROLE.friendRequestSender]: {
    permissions: [PERMISSION.friendsCancelRequest],
  },
  [ROLE.friendRequestRecipient]: {
    permissions: [PERMISSION.friendsAnswerRequest],
  },
  [ROLE.personSelf]: {
    when: { relation: 'self' },
    permissions: [...PROFILE_VIEWS],
  },
  [ROLE.personRequestable]: {
    when: { relation: 'other', friendRequestsFrom: 'everyone' },
    permissions: [PERMISSION.friendsSendRequest],
  },
  [ROLE.personRequestableInCommon]: {
    when: {
      relation: 'other',
      friendRequestsFrom: 'friends_of_friends',
      friendInCommon: true,
    },
    permissions: [PERMISSION.friendsSendRequest],
  },
  [ROLE.personInvitable]: {
    when: { relation: ['other', 'friend'], spaceInvitesFrom: 'everyone' },
    permissions: [PERMISSION.spacesInviteUser],
  },
  [ROLE.personInvitableFriend]: {
    when: { relation: 'friend', spaceInvitesFrom: 'friends' },
    permissions: [PERMISSION.spacesInviteUser],
  },
  ...Object.fromEntries(AUDIENCES.flatMap(audienceRoles)),
};

export const DEFAULT_PERMISSION_POLICY: PermissionPolicy<
  AppPolicyKey,
  AppLimit
> = definePolicy<AppPolicyKey, AppLimit>({
  version: PERMISSION_POLICY_VERSION,
  activeFromMs: 0,
  roles: {
    [ROLE.baseline]: {
      when: 'always',
      permissions: [
        PERMISSION.billingView,
        PERMISSION.profileEdit,
        PERMISSION.puzzlesCreateContent,
        PERMISSION.puzzlesReadOwnContent,
      ],
    },
    [ROLE.planGuest]: {
      when: { auth: 'anonymous' },
      permissions: [
        PERMISSION.puzzlesPlay,
        PERMISSION.spacesStart,
        PERMISSION.spacesCreate,
        PERMISSION.spacesJoin,
        ...MATCHMAKING_PERMISSIONS,
      ],
      limits: {
        [LIMIT.hostedSpaces]: 1,
        [LIMIT.unfinishedMultiplayerGames]: 1,
      },
      quotas: {
        [ACTION.puzzleRatedSolve]: ANONYMOUS_RATED,
        [ACTION.matchedGameStart]: ANONYMOUS_MATCHED,
      },
    },
    [ROLE.planFree]: {
      when: { auth: 'verified', membership: 'none' },
      permissions: [...ACCOUNT_PERMISSIONS, PERMISSION.billingSubscribe],
      limits: {
        [LIMIT.hostedSpaces]: 1,
        [LIMIT.unfinishedMultiplayerGames]: 1,
      },
      quotas: {
        [ACTION.puzzleRatedSolve]: UNLIMITED,
        [ACTION.matchedGameStart]: UNLIMITED,
      },
    },
    [ROLE.planPaid]: {
      when: { auth: 'verified', membership: 'active' },
      permissions: [...ACCOUNT_PERMISSIONS, PERMISSION.billingSubscribe],
      limits: {
        [LIMIT.hostedSpaces]: null,
        [LIMIT.unfinishedMultiplayerGames]: 1,
      },
      quotas: {
        [ACTION.puzzleRatedSolve]: UNLIMITED,
        [ACTION.matchedGameStart]: UNLIMITED,
      },
    },
    [ROLE.puzzleAuthor]: {
      permissions: [
        PERMISSION.puzzlesEditContent,
        PERMISSION.puzzlesPublishContent,
        PERMISSION.puzzlesPlaytestContent,
      ],
    },
    [ROLE.puzzlePlayer]: {
      permissions: [PERMISSION.puzzlesEditAttempt],
    },
    ...SOCIAL_ROLES,
    [ROLE.admin]: {
      when: { auth: 'verified', accountId: [] },
      permissions: [...ADMIN_PERMISSIONS],
    },
    [ROLE.spaceMember]: {
      permissions: [
        PERMISSION.spacesLeave,
        PERMISSION.gameSessionJoin,
        PERMISSION.gameSessionWatch,
        PERMISSION.gameMultiplayerWatch,
        PERMISSION.gameSessionPlay,
      ],
    },
    [ROLE.spaceHost]: {
      grants: [ROLE.spaceMember],
      permissions: [
        PERMISSION.spacesRename,
        PERMISSION.spacesStop,
        PERMISSION.spacesEnd,
        PERMISSION.spacesManageMembers,
        PERMISSION.spacesSelectGame,
        PERMISSION.spacesShowScreen,
        PERMISSION.spacesLeadPuzzle,
        PERMISSION.spacesLeadClassroom,
        PERMISSION.spacesRunRoom,
        PERMISSION.gameSessionCreate,
        PERMISSION.gameMultiplayerControl,
        PERMISSION.matchmakingSeekForSpace,
      ],
    },
    [ROLE.gameSessionCreator]: {
      permissions: [
        PERMISSION.gameSessionConfigure,
        PERMISSION.gameSessionInvite,
        PERMISSION.gameSessionBot,
        PERMISSION.gameSessionStart,
        PERMISSION.gameSessionCancel,
        PERMISSION.gameSessionRunLocal,
      ],
    },
  },
  restrictions: {
    accountOnly: {
      when: { auth: 'anonymous' },
      deny: ACCOUNT_ONLY,
      reason: 'requires_account',
    },
    billingOff: {
      when: { billing: 'off' },
      deny: BILLING_OFFER,
      reason: 'not_granted',
    },
    blockedPerson: {
      when: { relation: 'blocked' },
      deny: [
        PERMISSION.friendsSendRequest,
        PERMISSION.spacesInviteUser,
        ...PROFILE_VIEWS,
      ],
      reason: 'restricted',
    },
    alreadySubscribed: {
      when: { subscription: 'live' },
      deny: [PERMISSION.billingSubscribe],
      reason: 'not_granted',
    },
  },
  unlockRefs: {
    [PERMISSION.friendsUse]: {
      requires_account: {
        titleKey: 'unlock.friends.title',
        bodyKey: 'unlock.friends.body',
        ctaTarget: 'signup',
      },
    },
    [PERMISSION.peopleSearch]: {
      requires_account: {
        titleKey: 'unlock.people-search.title',
        bodyKey: 'unlock.people-search.body',
        ctaTarget: 'signup',
      },
    },
    [PERMISSION.notificationsReceive]: {
      requires_account: {
        titleKey: 'unlock.notifications.title',
        bodyKey: 'unlock.notifications.body',
        ctaTarget: 'signup',
      },
    },
    [PERMISSION.billingSubscribe]: {
      requires_account: {
        titleKey: 'unlock.billing-subscribe.title',
        ctaTarget: 'signup',
      },
    },
    [PERMISSION.billingManage]: SIGN_UP_UNLOCK,
    [PERMISSION.profileDeleteAccount]: PRIVACY_UNLOCK,
    [PERMISSION.profileExportData]: PRIVACY_UNLOCK,
    [LIMIT.unfinishedMultiplayerGames]: {
      limit_reached: { titleKey: 'unlock.multiplayer.finish.title' },
      restricted: { titleKey: 'unlock.game-session.finish.title' },
    },
    [PERMISSION.puzzlesCustomizeFeed]: SIGN_UP_UNLOCK,
    [PERMISSION.profilePostActivity]: SIGN_UP_UNLOCK,
    [PERMISSION.profileReact]: SIGN_UP_UNLOCK,
    [PERMISSION.friendsSendRequest]: SIGN_UP_UNLOCK,
    [PERMISSION.friendsCancelRequest]: SIGN_UP_UNLOCK,
    [PERMISSION.friendsAnswerRequest]: SIGN_UP_UNLOCK,
    [PERMISSION.adminAccess]: SIGN_UP_UNLOCK,
    [PERMISSION.puzzlesManage]: {
      ...SIGN_UP_UNLOCK,
      not_granted: { titleKey: 'unlock.puzzle-management.title' },
    },
    [LIMIT.hostedSpaces]: {
      limit_reached: {
        titleKey: 'unlock.hosted-spaces.title',
        bodyKey: 'unlock.hosted-spaces.body',
        ctaTarget: 'billing',
      },
    },
    [ACTION.matchedGameStart]: {
      quota_exhausted: {
        titleKey: 'unlock.matched.keep-playing.title',
        bodyKey: 'unlock.matched.keep-playing.body',
        ctaTarget: 'signup',
        secondaryCta: 'wait_for_reset',
      },
    },
    [ACTION.puzzleRatedSolve]: {
      quota_exhausted: {
        titleKey: 'unlock.rated.limit.title',
        bodyKey: 'unlock.rated.limit.body',
        ctaTarget: 'signup',
        secondaryCta: 'wait_for_reset',
      },
    },
  },
});

export function permissionPolicyForAdmins(
  accountIds: readonly string[]
): PermissionPolicy<AppPolicyKey, AppLimit> {
  return definePolicy<AppPolicyKey, AppLimit>({
    ...DEFAULT_PERMISSION_POLICY,
    roles: {
      ...DEFAULT_PERMISSION_POLICY.roles,
      [ROLE.admin]: {
        when: { auth: 'verified', accountId: [...new Set(accountIds)].sort() },
        permissions: [...ADMIN_PERMISSIONS],
      },
    },
  });
}
