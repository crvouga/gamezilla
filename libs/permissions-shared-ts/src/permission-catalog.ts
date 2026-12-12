import { defineCatalog } from '@pkgs/permissions-shared-ts/catalog';

export const PERMISSION = defineCatalog({
  adminAccess: 'admin:access',
  observatoryView: 'observatory:view',
  observatoryWatch: 'observatory:watch',
  syntheticPopulationView: 'synthetic-population:view',
  syntheticPopulationInspect: 'synthetic-population:inspect',
  syntheticPopulationConfigure: 'synthetic-population:configure',
  syntheticPopulationControl: 'synthetic-population:control',
  syntheticPopulationReplay: 'synthetic-population:replay',
  friendsUse: 'friends:use',
  peopleSearch: 'people:search',
  notificationsReceive: 'notifications:receive',
  profileDeleteAccount: 'profile:delete-account',
  profileExportData: 'profile:export-data',
  profileEdit: 'profile:edit',
  profilePostActivity: 'profile:post-activity',
  profileReact: 'profile:react',
  profileDeleteActivity: 'profile:delete-activity',
  profileView: 'profile:view',
  profileViewActivity: 'profile:view-activity',
  profileViewFriends: 'profile:view-friends',
  profileViewMatches: 'profile:view-matches',
  profileViewStats: 'profile:view-stats',
  profileViewPresence: 'profile:view-presence',
  friendsSendRequest: 'friends:send-request',
  friendsCancelRequest: 'friends:cancel-request',
  friendsAnswerRequest: 'friends:answer-request',
  billingView: 'billing:view',
  billingSubscribe: 'billing:subscribe',
  billingManage: 'billing:manage',
  matchmakingUse: 'matchmaking:use',
  matchmakingView: 'matchmaking:view',
  matchmakingStop: 'matchmaking:stop',
  matchmakingChangeRange: 'matchmaking:change-range',
  gameMultiplayerWatch: 'chess:multiplayer-watch',
  gameMultiplayerPlay: 'chess:multiplayer-play',
  gameMultiplayerResign: 'chess:multiplayer-resign',
  gameMultiplayerControl: 'chess:multiplayer-control',
  matchmakingSeekForSpace: 'matchmaking:seek-for-space',
  puzzlesPlay: 'puzzles:play',
  puzzlesCustomizeFeed: 'puzzles:customize-feed',
  puzzlesManage: 'puzzles:manage',
  puzzlesCreateContent: 'puzzles:create-content',
  puzzlesReadOwnContent: 'puzzles:read-own-content',
  puzzlesEditContent: 'puzzles:edit-content',
  puzzlesPublishContent: 'puzzles:publish-content',
  puzzlesPlaytestContent: 'puzzles:playtest-content',
  puzzlesEditAttempt: 'puzzles:edit-attempt',
  gameSessionCreate: 'chess:custom-create',
  gameSessionConfigure: 'chess:custom-configure',
  gameSessionInvite: 'chess:custom-invite',
  gameSessionBot: 'chess:custom-bot',
  gameSessionStart: 'chess:custom-start',
  gameSessionCancel: 'chess:custom-cancel',
  gameSessionJoin: 'chess:custom-join',
  gameSessionWatch: 'chess:custom-watch',
  gameSessionPlay: 'chess:custom-play',
  gameSessionRunLocal: 'chess:custom-run-local',
  spacesStart: 'spaces:start',
  spacesCreate: 'spaces:create',
  spacesJoin: 'spaces:join',
  spacesLeave: 'spaces:leave',
  spacesRename: 'spaces:rename',
  spacesStop: 'spaces:stop',
  spacesEnd: 'spaces:end',
  spacesManageMembers: 'spaces:manage-members',
  spacesSelectGame: 'spaces:select-game',
  spacesShowScreen: 'spaces:show-screen',
  spacesLeadPuzzle: 'spaces:lead-puzzle',
  spacesLeadClassroom: 'spaces:lead-classroom',
  spacesRunRoom: 'spaces:run-room',
  spacesInviteUser: 'spaces:invite-user',
});
export type AppPermission = (typeof PERMISSION)[keyof typeof PERMISSION];

export const LIMIT = defineCatalog({
  hostedSpaces: 'spaces:hosted',
  unfinishedMultiplayerGames: 'chess:unfinished-multiplayer-games',
});
export type AppLimit = (typeof LIMIT)[keyof typeof LIMIT];

export const ACTION = defineCatalog({
  puzzleRatedSolve: 'puzzle.rated.solve',
  matchedGameStart: 'game.matched.start',
});
export type AppAction = (typeof ACTION)[keyof typeof ACTION];

export const QUOTA_ACTIONS = [
  ACTION.puzzleRatedSolve,
  ACTION.matchedGameStart,
] as const;
export type AppQuota = (typeof QUOTA_ACTIONS)[number];

export const LEDGER_QUOTA_ACTIONS = [ACTION.puzzleRatedSolve] as const;
export type AppLedgerQuota = (typeof LEDGER_QUOTA_ACTIONS)[number];

export type AppPolicyKey = AppPermission | AppAction;

export type AppGrantKey = Exclude<AppPolicyKey, AppQuota>;

export function isQuotaAction(action: string): action is AppQuota {
  return QUOTA_ACTIONS.some((quota) => quota === action);
}

export const ROLE = defineCatalog({
  admin: 'admin',
  baseline: 'baseline',
  planGuest: 'plan:guest',
  planFree: 'plan:free',
  planPaid: 'plan:paid',
  puzzleAuthor: 'puzzle:author',
  puzzlePlayer: 'puzzle:player',
  spaceMember: 'space:member',
  spaceHost: 'space:host',
  activityAuthor: 'activity:author',
  friendRequestSender: 'friend-request:sender',
  friendRequestRecipient: 'friend-request:recipient',
  personSelf: 'person:self',
  personRequestable: 'person:requestable',
  personRequestableInCommon: 'person:requestable-in-common',
  personInvitable: 'person:invitable',
  personInvitableFriend: 'person:invitable-friend',
  profileAudience: 'audience:profile',
  profileFriendAudience: 'audience:profile:friend',
  activityAudience: 'audience:activity',
  activityFriendAudience: 'audience:activity:friend',
  friendsAudience: 'audience:friends',
  friendsFriendAudience: 'audience:friends:friend',
  matchesAudience: 'audience:matches',
  matchesFriendAudience: 'audience:matches:friend',
  statsAudience: 'audience:stats',
  statsFriendAudience: 'audience:stats:friend',
  presenceAudience: 'audience:presence',
  presenceFriendAudience: 'audience:presence:friend',
  gameSessionCreator: 'game-session:creator',
});
export type AppRole = (typeof ROLE)[keyof typeof ROLE];
export type PlanRole =
  | typeof ROLE.planGuest
  | typeof ROLE.planFree
  | typeof ROLE.planPaid;
export type SpacePresenceRole = 'host' | 'guest';
