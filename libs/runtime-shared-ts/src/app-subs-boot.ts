import { ownAccountPrivacy } from '@libs/account-privacy-shared-ts/account-privacy-query';
import { deletionReceipts } from '@libs/account-privacy-shared-ts/deletion-receipts-query';
import { downloadPersonalDataExport } from '@libs/account-privacy-shared-ts/download-personal-data-export-query';
import { ACCOUNT_PRIVACY_TABLES } from '@libs/account-privacy-shared-ts/tables';
import { ACCOUNT_PRIVACY_TOPIC_MAP } from '@libs/account-privacy-shared-ts/topic-map';
import { CLIENT_CONFIG_QUERIES } from '@libs/app-config-shared-ts/client-config-query';
import { CLIENT_CONFIG_TABLES } from '@libs/app-config-shared-ts/tables';
import { CLIENT_CONFIG_TOPIC_MAP } from '@libs/app-config-shared-ts/topic-map';
import { AUTH_QUERIES } from '@libs/auth-shared-ts/queries';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { AUTH_TOPIC_MAP } from '@libs/auth-shared-ts/topic-map';
import { BILLING_QUERIES } from '@libs/billing-shared-ts/queries';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { BILLING_TOPIC_MAP } from '@libs/billing-shared-ts/topic-map';
import { FRIENDS_QUERIES } from '@libs/friends-shared-ts/queries';
import { FRIENDS_TABLES } from '@libs/friends-shared-ts/tables';
import {
  FRIENDS_FOREIGN_TOPICS,
  FRIENDS_TOPIC_MAP,
} from '@libs/friends-shared-ts/topic-map';
import { multiplayerSessionQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-session-query';
import { multiplayerSpaceQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-space-query';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import { PROFILE_MATCH_QUERIES } from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import {
  MULTIPLAYER_FOREIGN_TOPICS,
  MULTIPLAYER_TOPIC_MAP,
} from '@libs/game-matchmaking-shared-ts/topic-map';
import { catalogueLoadQuery } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-query';
import { catalogueLoadTable } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-table';
import { CATALOGUE_LOAD_TOPIC_MAP } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-topic-map';
import { catalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { chessPuzzleById } from '@libs/game-puzzle-shared-ts/by-id-query';
import { CONTENT_QUERIES } from '@libs/game-puzzle-shared-ts/content-query-registry';
import { chessPuzzleFeedSettings } from '@libs/game-puzzle-shared-ts/feed-settings-query';
import { chessPuzzleInteractions } from '@libs/game-puzzle-shared-ts/interactions-query';
import {
  chessPuzzleNearest,
  chessPuzzlePool,
} from '@libs/game-puzzle-shared-ts/pool-query';
import { chessPuzzleProfile } from '@libs/game-puzzle-shared-ts/profile-query';
import { PUZZLE_TABLES } from '@libs/game-puzzle-shared-ts/puzzle-tables';
import { PUZZLE_TOPIC_MAP } from '@libs/game-puzzle-shared-ts/puzzle-topic-map';
import { chessPuzzleRatingEvents } from '@libs/game-puzzle-shared-ts/rating-events-query';
import {
  GAME_SESSION_SEATS_TABLES,
  GAME_SESSION_SEATS_TOPIC_MAP,
  gameSessionSeatsQuery,
} from '@libs/game-session-sub-shared-ts/game-session-seats';
import {
  lessonCompletions,
  lessonCompletionTopic,
  myLessonCompletions,
} from '@libs/game-session-sub-shared-ts/lesson-completions';
import { NOTIFICATIONS_QUERIES } from '@libs/notifications-shared-ts/notifications-active-query';
import { NOTIFICATIONS_TABLES } from '@libs/notifications-shared-ts/tables';
import { NOTIFICATIONS_TOPIC_MAP } from '@libs/notifications-shared-ts/topic-map';
import { liveSession } from '@libs/observatory-shared-ts/live-session-query';
import {
  myLiveWatches,
  OBSERVATORY_TOPIC_MAP,
} from '@libs/observatory-shared-ts/live-watch-query';
import { onlineNow } from '@libs/observatory-shared-ts/online-now-query';
import { OBSERVATORY_TABLES } from '@libs/observatory-shared-ts/tables';
import { PERMISSIONS_QUERIES } from '@libs/permissions-shared-ts/queries';
import { PERMISSIONS_TABLES } from '@libs/permissions-shared-ts/tables';
import { PERMISSIONS_TOPIC_MAP } from '@libs/permissions-shared-ts/topic-map';
import { PROFILE_QUERIES } from '@libs/profile-shared-ts/queries';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { PROFILE_TOPIC_MAP } from '@libs/profile-shared-ts/topic-map';
import { SPACE_QUERIES } from '@libs/spaces-shared-ts/queries';
import { SPACES_TABLES } from '@libs/spaces-shared-ts/tables';
import {
  SPACES_FOREIGN_TOPICS,
  SPACES_TOPIC_MAP,
} from '@libs/spaces-shared-ts/topic-map';
import { type ComposedSubs, composeSubs } from '@libs/sub-shared-ts/compose';
import { defineSub, type SubManifest } from '@libs/sub-shared-ts/manifest';
import { SYNTHETIC_POPULATION_QUERIES } from '@libs/synthetic-population-shared-ts/population-queries';
import { SYNTHETIC_POPULATION_TABLES } from '@libs/synthetic-population-shared-ts/tables';
import type { APP as FullApp } from './app-subs';
import { BOOT_PUZZLE_CONTENTS, BOOT_TURN_GAMES } from './boot-game-plugins';

export { loadBootGamePlugins } from './boot-game-plugins';

const NO_BOOT_MUTATIONS = () => Promise.resolve([] as const);

export const SURFACED_MUTATION_NAMES: readonly string[] = [
  'abortMultiplayer',
  'acceptFriendRequest',
  'acceptMultiplayerDraw',
  'acceptMultiplayerRematch',
  'archiveNotification',
  'chooseMultiplayerSetup',
  'claimUsername',
  'confirmAccountDeletion',
  'declineMultiplayerDraw',
  'declineMultiplayerRematch',
  'dismissMultiplayerResultNotice',
  'dismissNotification',
  'findChessOpponent',
  'findNewChessOpponent',
  'joinSpace',
  'markAllNotificationsRead',
  'markNotificationRead',
  'offerMultiplayerDraw',
  'offerMultiplayerRematch',
  'playMultiplayerMove',
  'requestPersonalDataExport',
  'resignMultiplayer',
  'sendFriendRequest',
  'settleMultiplayerClock',
  'startPuzzleImport',
  'stopFindingChessOpponent',
  'stopPuzzleImport',
];

const BOOT_SUBS: readonly SubManifest[] = [
  defineSub({
    name: 'auth',
    tables: AUTH_TABLES,
    topicMap: AUTH_TOPIC_MAP,
    sessionQueries: [
      'ownUser',
      'ownDevices',
      'ownAccountDevices',
      'ownExternalAccounts',
    ],
    queries: AUTH_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'account-privacy',
    tables: ACCOUNT_PRIVACY_TABLES,
    topicMap: ACCOUNT_PRIVACY_TOPIC_MAP,
    readsForeign: ['auth_account_devices'],
    queries: [ownAccountPrivacy, downloadPersonalDataExport, deletionReceipts],
    sessionQueries: ['ownAccountPrivacy', 'deletionReceipts'],
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'profile',
    tables: PROFILE_TABLES,
    topicMap: PROFILE_TOPIC_MAP,
    sessionQueries: ['ownProfile', 'ownProfileDetails', 'ownPrivacySettings'],
    queries: PROFILE_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'client-config',
    tables: CLIENT_CONFIG_TABLES,
    topicMap: CLIENT_CONFIG_TOPIC_MAP,
    sessionQueries: ['clientConfig'],
    queries: CLIENT_CONFIG_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'spaces',
    tables: SPACES_TABLES,
    topicMap: SPACES_TOPIC_MAP,
    foreignTopics: SPACES_FOREIGN_TOPICS,
    sessionQueries: ['openSpaceSessions', 'mySpaces', 'mySpaceUsers'],
    queries: SPACE_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'friends',
    tables: FRIENDS_TABLES,
    topicMap: FRIENDS_TOPIC_MAP,
    foreignTopics: FRIENDS_FOREIGN_TOPICS,
    readsForeign: ['profile', 'profile_privacy_settings'],
    sessionQueries: ['friendships', 'friendRequests', 'userBlocks'],
    queries: FRIENDS_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'notifications',
    tables: NOTIFICATIONS_TABLES,
    topicMap: NOTIFICATIONS_TOPIC_MAP,
    sessionQueries: ['notificationsActive'],
    queries: NOTIFICATIONS_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'game-puzzle',
    tables: PUZZLE_TABLES,
    readsForeign: [],
    topicMap: PUZZLE_TOPIC_MAP,
    sessionQueries: [
      'chessPuzzleProfile',
      'chessPuzzleFeedSettings',
      'chessPuzzleInteractions',
      'chessPuzzleRatingEvents',
    ],
    queries: [
      ...CONTENT_QUERIES,
      chessPuzzleProfile,
      chessPuzzleFeedSettings,
      chessPuzzleInteractions,
      chessPuzzleRatingEvents,
      chessPuzzlePool,
      chessPuzzleNearest,
      chessPuzzleById,
    ],
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'puzzle-catalogue',
    tables: [catalogueLoadTable],
    topicMap: CATALOGUE_LOAD_TOPIC_MAP,
    queries: [catalogueLoadQuery, catalogueSource],
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'game-session',
    tables: [
      ...MULTIPLAYER_TABLES,
      ...GAME_SESSION_SEATS_TABLES,
      lessonCompletions,
    ],
    readsForeign: ['profile', 'spaces'],
    topicMap: {
      ...MULTIPLAYER_TOPIC_MAP,
      ...GAME_SESSION_SEATS_TOPIC_MAP,
      game_lesson_completions: lessonCompletionTopic,
    },
    foreignTopics: MULTIPLAYER_FOREIGN_TOPICS,
    queries: [
      multiplayerSessionQuery,
      multiplayerSpaceQuery,
      gameSessionSeatsQuery,
      myLessonCompletions,
      ...PROFILE_MATCH_QUERIES,
    ],
    sessionQueries: [
      'chessMultiplayerSession',
      gameSessionSeatsQuery.name,
      myLessonCompletions.name,
    ],
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'billing',
    tables: BILLING_TABLES,
    topicMap: BILLING_TOPIC_MAP,
    sessionQueries: ['mySubscription', 'myCancellationFeedback'],
    queries: BILLING_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'permissions',
    tables: PERMISSIONS_TABLES,
    topicMap: PERMISSIONS_TOPIC_MAP,
    sessionQueries: ['permissionQuotaLedger'],
    queries: PERMISSIONS_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'synthetic-population',
    tables: SYNTHETIC_POPULATION_TABLES,
    topicMap: {},
    queries: SYNTHETIC_POPULATION_QUERIES,
    mutations: NO_BOOT_MUTATIONS,
  }),
  defineSub({
    name: 'observatory',
    tables: OBSERVATORY_TABLES,
    topicMap: OBSERVATORY_TOPIC_MAP,
    queries: [myLiveWatches, onlineNow, liveSession],
    sessionQueries: ['myLiveWatches'],
    mutations: NO_BOOT_MUTATIONS,
  }),
];

const composed = composeSubs(BOOT_SUBS);

export const APP: typeof FullApp & ComposedSubs = {
  ...composed,
  turnGames: BOOT_TURN_GAMES,
  puzzleContents: BOOT_PUZZLE_CONTENTS,
  surfacedMutationNames: SURFACED_MUTATION_NAMES,
  mutations: () =>
    import('./app-subs-mutations').then((mod) => mod.loadAppMutations()),
};
