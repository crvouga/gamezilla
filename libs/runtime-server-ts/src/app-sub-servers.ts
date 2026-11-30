import { createAccountPrivacyServer } from '@libs/account-privacy-server-ts/sub-server';
import { AUTH_SERVER } from '@libs/auth-server-ts/sub-server';
import { createBillingServer } from '@libs/billing-server-ts/sub-server';
import { FRIENDS_SERVER } from '@libs/friends-server-ts/sub-server';
import { FRIENDS_BLOCK_RELATION } from '@libs/friends-shared-ts/block-relation';
import { TURN_GAMES } from '@libs/game-catalog-shared-ts/turn-games';
import { catalogueLoadServers } from '@libs/game-puzzle-server-ts/catalogue-load-server';
import { gamePuzzleServers } from '@libs/game-puzzle-shared-ts/puzzle-sub-server';
import { createGameSessionServer } from '@libs/game-session-server-ts/sub-server';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { NOTIFICATIONS_SERVER } from '@libs/notifications-server-ts/sub-server';
import { createObservatoryAdminServer } from '@libs/observatory-server-ts/admin-server';
import { ADMINISTRATION_GATE_SERVER } from '@libs/observatory-server-ts/administration-gate';
import { createLiveReportingServer } from '@libs/observatory-server-ts/sub-server';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { createSpacesServer } from '@libs/spaces-server-ts/sub-server';
import type { SubServer } from '@libs/sub-shared-ts/server';
import { SYNTHETIC_POPULATION_ADMIN_SERVER } from '@libs/synthetic-population-server-ts/admin-server';
import { syntheticPopulationForObservatory } from '@libs/synthetic-population-server-ts/observatory-port';
import { SYNTHETIC_POPULATION_SERVER } from '@libs/synthetic-population-server-ts/sub-server';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';

export type AppSubServerDeps = {
  readonly rooms: RoomServicePort;
  readonly billing: MembershipProviders | null;
};

export function appSubServers(deps: AppSubServerDeps): readonly SubServer[] {
  return [
    ADMINISTRATION_GATE_SERVER,
    AUTH_SERVER,
    createAccountPrivacyServer(APP.accountPrivacy, deps.rooms),
    createSpacesServer(deps.rooms, FRIENDS_BLOCK_RELATION),
    ...gamePuzzleServers(GAME_DEFINITIONS),
    ...catalogueLoadServers(TURN_GAMES),
    createGameSessionServer(deps.rooms, TURN_GAMES),
    FRIENDS_SERVER,
    NOTIFICATIONS_SERVER,
    SYNTHETIC_POPULATION_SERVER,
    createLiveReportingServer(syntheticPopulationForObservatory),
    createObservatoryAdminServer(syntheticPopulationForObservatory),
    SYNTHETIC_POPULATION_ADMIN_SERVER,
    createBillingServer(deps.billing),
  ];
}
