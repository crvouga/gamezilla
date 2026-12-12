import type { AppGrantKey, AppLimit, AppPolicyKey } from './permission-catalog';
import { ACTION, isQuotaAction, LIMIT, PERMISSION } from './permission-catalog';

export type CatalogKey = AppPolicyKey | AppLimit;

export const CAPABILITY_KEYS = {
  'open the administration site': PERMISSION.adminAccess,
  'view the User Observatory': PERMISSION.observatoryView,
  'watch someone live': PERMISSION.observatoryWatch,
  'view the Synthetic Population panel': PERMISSION.syntheticPopulationView,
  'inspect a Synthetic User': PERMISSION.syntheticPopulationInspect,
  'configure the Synthetic Population': PERMISSION.syntheticPopulationConfigure,
  'control a Synthetic User': PERMISSION.syntheticPopulationControl,
  'replay Synthetic User decisions': PERMISSION.syntheticPopulationReplay,
  'keep a friends list': PERMISSION.friendsUse,
  'use people search': PERMISSION.peopleSearch,
  'get notifications': PERMISSION.notificationsReceive,
  'delete their account': PERMISSION.profileDeleteAccount,
  'take a personal-data export': PERMISSION.profileExportData,
  'edit their profile': PERMISSION.profileEdit,
  'post to their activity': PERMISSION.profilePostActivity,
  'react to activity': PERMISSION.profileReact,
  'delete an activity post': PERMISSION.profileDeleteActivity,
  'see a profile': PERMISSION.profileView,
  "see a profile's activity": PERMISSION.profileViewActivity,
  "see a profile's friends": PERMISSION.profileViewFriends,
  "see a profile's matches": PERMISSION.profileViewMatches,
  "see a profile's stats": PERMISSION.profileViewStats,
  'see whether someone is online': PERMISSION.profileViewPresence,
  'send a friend request': PERMISSION.friendsSendRequest,
  'cancel a friend request': PERMISSION.friendsCancelRequest,
  'answer a friend request': PERMISSION.friendsAnswerRequest,
  'see the billing plans': PERMISSION.billingView,
  subscribe: PERMISSION.billingSubscribe,
  'use the billing portal': PERMISSION.billingManage,
  'wait for a match': PERMISSION.matchmakingUse,
  'see their matchmaking wait': PERMISSION.matchmakingView,
  'stop waiting for a match': PERMISSION.matchmakingStop,
  'change their matchmaking range': PERMISSION.matchmakingChangeRange,
  'watch a matched game': PERMISSION.gameMultiplayerWatch,
  'play multiplayer chess': PERMISSION.gameMultiplayerPlay,
  'resign multiplayer chess': PERMISSION.gameMultiplayerResign,
  'control a matched game for the space': PERMISSION.gameMultiplayerControl,
  'find an opponent for the space': PERMISSION.matchmakingSeekForSpace,
  'start another matched game': LIMIT.unfinishedMultiplayerGames,
  'play puzzles': PERMISSION.puzzlesPlay,
  'customize the puzzle feed': PERMISSION.puzzlesCustomizeFeed,
  'add puzzles': PERMISSION.puzzlesManage,
  'create a puzzle or pack draft': PERMISSION.puzzlesCreateContent,
  'read their puzzle drafts': PERMISSION.puzzlesReadOwnContent,
  'edit a puzzle or pack draft': PERMISSION.puzzlesEditContent,
  'playtest a puzzle draft': PERMISSION.puzzlesPlaytestContent,
  'publish a puzzle or pack': PERMISSION.puzzlesPublishContent,
  'continue a puzzle attempt': PERMISSION.puzzlesEditAttempt,
  'start a rated puzzle': ACTION.puzzleRatedSolve,
  'start a matched game today': ACTION.matchedGameStart,
  'start a space': PERMISSION.spacesStart,
  'join a space': PERMISSION.spacesJoin,
  'host another open space': LIMIT.hostedSpaces,
  'leave the space': PERMISSION.spacesLeave,
  'take part in the space': PERMISSION.spacesParticipate,
  'rename a space': PERMISSION.spacesRename,
  'stop a space': PERMISSION.spacesStop,
  'manage who is in the space': PERMISSION.spacesManageMembers,
  'make the game choice': PERMISSION.spacesSelectGame,
  'change what the space shows': PERMISSION.spacesShowScreen,
  'lead the space puzzle': PERMISSION.spacesLeadPuzzle,
  'lead the space classroom': PERMISSION.spacesLeadClassroom,
  'run the space from their device': PERMISSION.spacesRunRoom,
  'invite someone to a space': PERMISSION.spacesInviteUser,
  'create a game session': PERMISSION.gameSessionCreate,
  'configure a game session': PERMISSION.gameSessionConfigure,
  'invite a game session participant': PERMISSION.gameSessionInvite,
  'configure a game session bot': PERMISSION.gameSessionBot,
  'start a game session': PERMISSION.gameSessionStart,
  'cancel a game session': PERMISSION.gameSessionCancel,
  'join a game session': PERMISSION.gameSessionJoin,
  'watch a game session': PERMISSION.gameSessionWatch,
  'play a game session': PERMISSION.gameSessionPlay,
  'run a game session on their device': PERMISSION.gameSessionRunLocal,
} as const satisfies Readonly<Record<string, CatalogKey>>;

export type CapabilityId = keyof typeof CAPABILITY_KEYS;

export function catalogKeys(): readonly CatalogKey[] {
  return [
    ...Object.values(PERMISSION),
    ...Object.values(LIMIT),
    ...Object.values(ACTION),
  ];
}

function isCapabilityId(id: string): id is CapabilityId {
  return Object.hasOwn(CAPABILITY_KEYS, id);
}

export function capabilityKey(id: string): CatalogKey {
  if (!isCapabilityId(id)) {
    throw new Error(`conformance: "${id}" is not a declared capability`);
  }
  return CAPABILITY_KEYS[id];
}

function isLimitKey(key: string): key is AppLimit {
  return Object.values(LIMIT).includes(key);
}

export function grantKeyOf(id: string): AppGrantKey {
  const key = capabilityKey(id);
  if (isLimitKey(key) || isQuotaAction(key)) {
    throw new Error(`conformance: "${id}" is not decided by a grant`);
  }
  return key;
}
