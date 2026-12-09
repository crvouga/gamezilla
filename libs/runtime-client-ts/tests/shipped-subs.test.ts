import { describe, expect, test } from 'bun:test';
import { APP_SUB_CLIENTS } from '@libs/runtime-client-ts/app-sub-clients';
import { APP, APP_SUBS } from '@libs/runtime-shared-ts/app-subs';
import { composeSubClients } from '@libs/sub-client-ts/compose-client';

const DATA_NAMES = [
  'auth',
  'account-privacy',
  'profile',
  'client-config',
  'spaces',
  'friends',
  'notifications',
  'game-puzzle',
  'puzzle-catalogue',
  'game-session',
  'billing',
  'permissions',
  'synthetic-population',
  'observatory',
] as const;

const CLIENT_NAMES = [
  'profile',
  'account-privacy',
  'spaces',
  'puzzle-link',
  'multiplayer-link',
  'friends',
  'notifications',
  'search',
  'billing',
  'observatory',
  'synthetic-population',
  'puzzle-catalogue',
] as const;

const TABLE_NAMES = [
  'auth_account_devices',
  'auth_devices',
  'auth_external_accounts',
  'auth_users',
  'billing_account_closures',
  'billing_cancellation_feedback',
  'billing_payment_evidence',
  'billing_reconciliation_progress',
  'billing_subscriptions',
  'chess_game_session_seats',
  'chess_multiplayer_commands',
  'chess_multiplayer_games',
  'chess_multiplayer_hands',
  'chess_multiplayer_hidden',
  'chess_multiplayer_players',
  'chess_multiplayer_ratings',
  'chess_multiplayer_setups',
  'chess_opponent_searches',
  'chess_puzzle_feed_settings',
  'chess_puzzle_interactions',
  'chess_puzzle_load',
  'chess_puzzle_profiles',
  'chess_puzzle_rating_events',
  'chess_puzzles',
  'client_config',
  'friends_blocks',
  'friends_friendships',
  'friends_requests',
  'game_lesson_completions',
  'notifications',
  'permissions_quota_ledger',
  'population_commands',
  'population_config',
  'population_events',
  'population_live_sessions',
  'population_live_watches',
  'population_sign_in_mail',
  'population_users',
  'population_workers',
  'profile',
  'profile_account_privacy',
  'profile_activity_posts',
  'profile_activity_reactions',
  'profile_deletion_receipts',
  'profile_details',
  'profile_legal_preservations',
  'profile_privacy_settings',
  'puzzle_content_attempts',
  'puzzle_content_completions',
  'puzzle_content_documents',
  'puzzle_content_drafts',
  'puzzle_content_pack_items',
  'puzzle_content_positions',
  'puzzle_content_publications',
  'puzzle_content_revisions',
  'spaces',
  'spaces_open_sessions',
  'spaces_users',
] as const;

const QUERY_NAMES = [
  'billingSummary',
  'chessMultiplayerSession',
  'chessMultiplayerSpace',
  'chessPuzzleById',
  'chessPuzzleFeedSettings',
  'chessPuzzleImport',
  'chessPuzzleInteractions',
  'chessPuzzleNearest',
  'chessPuzzlePool',
  'chessPuzzleProfile',
  'chessPuzzleRatingEvents',
  'clientConfig',
  'deletionReceipts',
  'downloadPersonalDataExport',
  'friendRequests',
  'friendships',
  'gameSessionSeats',
  'matchActivity',
  'matchLeaderboard',
  'matchRecord',
  'myCancellationFeedback',
  'myLessonCompletions',
  'myLiveWatches',
  'mySpaceUsers',
  'mySpaces',
  'mySubscription',
  'notificationsActive',
  'observatory.liveSession',
  'observatory.onlineNow',
  'openSpaceSessions',
  'ownAccountDevices',
  'ownAccountPrivacy',
  'ownDevices',
  'ownExternalAccounts',
  'ownPrivacySettings',
  'ownProfile',
  'ownProfileDetails',
  'ownUser',
  'permissionQuotaLedger',
  'profilesByIds',
  'puzzleCatalogueSource',
  'puzzleContentAttemptsOwned',
  'puzzleContentCompletionsOwned',
  'puzzleContentDocumentsById',
  'puzzleContentDraftCopies',
  'puzzleContentEditions',
  'puzzleContentOwned',
  'puzzleContentPackItems',
  'puzzleContentPlatformPacks',
  'puzzleContentPositionsOwned',
  'puzzleContentPublished',
  'recommendedFriends',
  'recommendedSpaces',
  'searchProfiles',
  'spaceByLink',
  'syntheticPopulation.directory',
  'syntheticPopulation.overview',
  'syntheticPopulation.user',
  'syntheticPopulation.userEvents',
  'userActivityFeed',
  'userBlocks',
  'userFriendsList',
  'userProfileView',
] as const;

const MUTATION_NAMES = [
  'abortMultiplayer',
  'acceptFriendRequest',
  'acceptMultiplayerDraw',
  'acceptMultiplayerRematch',
  'addSpaceUser',
  'appendPuzzleInteraction',
  'applyEnsuredUsername',
  'archiveNotification',
  'blockUser',
  'cancelFriendRequest',
  'changePuzzleAttempt',
  'chooseMultiplayerSetup',
  'choosePuzzleContentDraft',
  'choosePuzzleContinuation',
  'claimUsername',
  'closeEndedOpenSessions',
  'closeStoppedOpenSessions',
  'commandAllSyntheticUsers',
  'commandSyntheticUser',
  'completeGameLesson',
  'configureSyntheticPopulation',
  'confirmAccountDeletion',
  'confirmCheckoutReturn',
  'consumeQuota',
  'createActivityPost',
  'createPuzzleContent',
  'createPuzzleFromPack',
  'createSpace',
  'declineFriendRequest',
  'declineMultiplayerDraw',
  'declineMultiplayerRematch',
  'deleteActivityPost',
  'dismissMultiplayerResultNotice',
  'dismissNotification',
  'editPuzzlePack',
  'endSpace',
  'ensureDevice',
  'ensureProfile',
  'findChessOpponent',
  'findNewChessOpponent',
  'inspectSyntheticUser',
  'joinSpace',
  'leaveSpace',
  'markAllNotificationsRead',
  'markNotificationRead',
  'markSpaceJoinAnnounced',
  'noteGameSessionSeats',
  'observatory.watchLiveSession',
  'offerMultiplayerDraw',
  'offerMultiplayerRematch',
  'openBillingPortal',
  'patchAvatar',
  'performNotificationAction',
  'playMultiplayerMove',
  'publishPuzzleContent',
  'ratePuzzleAttempt',
  'refreshMembership',
  'removeFriend',
  'removeSpaceUser',
  'renameSpace',
  'replaySyntheticUser',
  'requestPersonalDataExport',
  'resignMultiplayer',
  'restartPuzzleAttempt',
  'savePuzzleContentDraft',
  'savePuzzleFeedSettings',
  'sendFriendRequest',
  'settleMultiplayerClock',
  'shareCancellationFeedback',
  'startCheckout',
  'startPuzzleAttempt',
  'startPuzzleImport',
  'startPuzzlePlaytest',
  'startSpace',
  'stopFindingChessOpponent',
  'stopPuzzleImport',
  'stopSpace',
  'toggleActivityReaction',
  'unblockUser',
  'updatePrivacySettings',
  'updateProfileDetails',
  'uploadCatalogueSource',
  'validatePuzzleContentDraft',
  'withdrawPuzzleContent',
] as const;

function expectDepthOne(
  nodes: readonly { readonly subs?: readonly unknown[] | undefined }[]
): void {
  for (const node of nodes) expect(node.subs ?? []).toEqual([]);
}

describe('shipped subs', () => {
  test('the data fold is the flat sibling list in shipped order', () => {
    expect(APP_SUBS.map((sub) => sub.name)).toEqual([...DATA_NAMES]);
    expect(APP.subNames).toEqual([...DATA_NAMES]);
    expect(APP.subNames).not.toContain('search');
    expectDepthOne(APP_SUBS);
  });

  // regression: shipped-sub-private-setup-inventory
  test('the data fold still yields the shipped tables, queries, and mutations', async () => {
    // regression: puzzle-publication-table-unlisted-in-shipped-contract
    expect(APP.tableNames).toEqual([...TABLE_NAMES]);
    expect(Object.keys(APP.queries).sort()).toEqual([...QUERY_NAMES]);
    expect(Object.keys(await APP.mutations()).sort()).toEqual([
      ...MUTATION_NAMES,
    ]);
  });

  test('administration lives under /admin and loads only when opened', () => {
    const { routes } = composeSubClients(APP_SUB_CLIENTS);
    const admin = routes.filter((route) => /^\/admin(?:\/|$)/.test(route.path));
    expect(admin.map((route) => route.path)).toContain('/admin');
    expect(admin.map((route) => route.path)).toContain('/admin/puzzles');
    expect(admin.map((route) => route.path)).toContain('/admin/observatory');
    expect(routes.map((route) => route.path)).not.toContain('/puzzles');
    for (const route of admin)
      expect(route.component).toHaveProperty('preload');
  });

  test('the client list is flat, and search sits between notifications and billing', () => {
    expect(APP_SUB_CLIENTS.map((sub) => sub.name)).toEqual([...CLIENT_NAMES]);
    expect(composeSubClients(APP_SUB_CLIENTS).subNames).toEqual([
      ...CLIENT_NAMES,
    ]);
    expectDepthOne(APP_SUB_CLIENTS);
    const names = [...CLIENT_NAMES];
    expect(names.indexOf('search')).toBe(names.indexOf('notifications') + 1);
    expect(names.indexOf('billing')).toBe(names.indexOf('search') + 1);
  });
});
