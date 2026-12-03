import { ACCOUNT_PRIVACY_SUB } from '@libs/account-privacy-shared-ts/sub';
import { CLIENT_CONFIG_SUB } from '@libs/app-config-shared-ts/sub';
import { AUTH_SUB } from '@libs/auth-shared-ts/sub';
import { BILLING_SUB } from '@libs/billing-shared-ts/sub';
import { FRIENDS_SUB } from '@libs/friends-shared-ts/sub';
import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { catalogueLoadSubs } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { gamePuzzleSubs } from '@libs/game-puzzle-shared-ts/sub';
import { createGameSessionSub } from '@libs/game-session-sub-shared-ts/sub';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { NOTIFICATIONS_SUB } from '@libs/notifications-shared-ts/sub';
import { OBSERVATORY_SUB } from '@libs/observatory-shared-ts/sub';
import { PERMISSIONS_SUB } from '@libs/permissions-shared-ts/sub';
import { PROFILE_SUB } from '@libs/profile-shared-ts/sub';
import { SPACES_SUB } from '@libs/spaces-shared-ts/sub';
import { composeSubs } from '@libs/sub-shared-ts/compose';
import type { SubManifest } from '@libs/sub-shared-ts/manifest';
import { SYNTHETIC_POPULATION_SUB } from '@libs/synthetic-population-shared-ts/sub';

export const APP_SUBS: readonly SubManifest[] = [
  AUTH_SUB,
  ACCOUNT_PRIVACY_SUB,
  PROFILE_SUB,
  CLIENT_CONFIG_SUB,
  SPACES_SUB,
  FRIENDS_SUB,
  NOTIFICATIONS_SUB,
  ...gamePuzzleSubs(GAME_DEFINITIONS),
  ...catalogueLoadSubs(TURN_GAMES),
  createGameSessionSub(TURN_GAMES.games),
  BILLING_SUB,
  PERMISSIONS_SUB,
  SYNTHETIC_POPULATION_SUB,
  OBSERVATORY_SUB,
];

export const APP = composeSubs(APP_SUBS);
