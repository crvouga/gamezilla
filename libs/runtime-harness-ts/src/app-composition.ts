import { ACCOUNT_PRIVACY_HARNESS_SLICE } from '@libs/account-privacy-harness-ts/account-privacy-harness-slice';
import { BILLING_HARNESS_ACTIONS } from '@libs/billing-harness-ts/billing-actions';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { CHESS_HARNESS_ACTIONS } from '@libs/chess-puzzle-harness-ts/chess-actions';
import { seedChessPuzzlesForHarness } from '@libs/chess-puzzle-harness-ts/chess-harness-seed';
import { nextPuzzleDifferent } from '@libs/chess-puzzle-harness-ts/chess-properties';
import { FRIENDS_HARNESS_ACTIONS } from '@libs/friends-harness-ts/friends-actions';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import type { HarnessComposition } from '@libs/harness-ts/composition';
import { defineProductSystem } from '@libs/harness-ts/define-product-system';
import { PROFILE_HARNESS_ACTIONS } from '@libs/profile-harness-ts/profile-actions';
import { APP_SUB_CLIENTS } from '@libs/runtime-client-ts/app-sub-clients';
import { APP_AUTH_PROVIDER } from '@libs/runtime-server-ts/app-auth-provider';
import { appSubServers } from '@libs/runtime-server-ts/app-sub-servers';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { SEARCH_HARNESS_ACTIONS } from '@libs/search-harness-ts/search-actions';
import { searchDoesNotHang } from '@libs/search-harness-ts/search-properties';
import { seedSokobanJourneyPacks } from '@libs/sokoban-harness-ts/sokoban-journey-packs';
import { createInProcessRoomNode } from '@libs/spaces-harness-ts/in-process-room-node';
import { SPACES_HARNESS_ACTIONS } from '@libs/spaces-harness-ts/space-actions';
import { changeAvailableSpace, saveLayoutPreferences } from './device-layout';
import {
  followTrail,
  prepareRecoveryCopy,
  recordTrail,
  recoverApp,
} from './privacy-retention';

export const APP_COMPOSITION: HarnessComposition = {
  name: 'app',
  authProvider: APP_AUTH_PROVIDER,
  app: APP,
  clients: APP_SUB_CLIENTS,
  servers: (deps) => appSubServers(deps),
  migratePostgres: async (args) => {
    const { migrateHarnessPostgres } = await import(
      '@libs/runtime-server-ts/migrate-harness-postgres'
    );
    await migrateHarnessPostgres(args);
  },
  migrateFingerprint: 'libs/runtime reconcilePostgres',
  roomNode: (env, gateway) =>
    createInProcessRoomNode(env, { games: GAME_DEFINITIONS, gateway }),
  seedServer: async (sqlClient) => {
    await seedChessPuzzlesForHarness(sqlClient);
    // The packs a journey plays reach every device by sync, as in production.
    await seedSokobanJourneyPacks(sqlClient);
  },
  billingOffer: PLUS_MEMBERSHIP_OFFER,
  properties: [searchDoesNotHang, nextPuzzleDifferent],
  actions: [
    prepareRecoveryCopy,
    recoverApp,
    recordTrail,
    followTrail,
    changeAvailableSpace,
    saveLayoutPreferences,
    ...(ACCOUNT_PRIVACY_HARNESS_SLICE.actions ?? []),
    ...SPACES_HARNESS_ACTIONS,
    ...CHESS_HARNESS_ACTIONS,
    ...PROFILE_HARNESS_ACTIONS,
    ...SEARCH_HARNESS_ACTIONS,
    ...FRIENDS_HARNESS_ACTIONS,
    ...BILLING_HARNESS_ACTIONS,
  ],
};

export const APP_SYSTEM = defineProductSystem(APP_COMPOSITION);
