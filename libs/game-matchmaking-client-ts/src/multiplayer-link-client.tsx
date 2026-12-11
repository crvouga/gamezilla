import { MULTIPLAYER_LINK_ROUTE } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import { ProfileScreenSlotsProvider } from '@libs/profile-client-ts/profile-screen-slots';
import { SpaceOfferProvider } from '@libs/spaces-client-ts/space-offer-context';
import { defineSubClient } from '@libs/sub-client-ts/client';
import {
  deferredComponent,
  deferredModule,
} from '@pkgs/async-root-client-ts/deferred-component';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  MatchActivityPlaceholder,
  MatchLeaderboardSectionPlaceholder,
} from './profile-match-placeholders';
import { useUnfinishedGame } from './use-unfinished-game';

const MULTIPLAYER_LINK_SCREEN = deferredModule(
  () => import('./multiplayer-link-screen')
);
const MultiplayerLinkScreenView = deferredComponent(
  () => import('./multiplayer-link-screen-view'),
  'MultiplayerLinkScreenView'
);
const PROFILE_MATCH_ACTIVITY = deferredModule(
  () => import('./profile-match-activity')
);
const PROFILE_MATCH_LEADERBOARD = deferredModule(
  () => import('./profile-match-leaderboard')
);
const ProfileGameArt = deferredComponent(
  () => import('./profile-game-art'),
  'ProfileGameArt',
  { fallback: () => null }
);
const ReturnToGameInSpace = deferredComponent(
  () => import('./return-to-game-offer'),
  'ReturnToGameInSpace',
  { fallback: () => null }
);
const DeferredReturnToGameDock = deferredComponent(
  () => import('./return-to-game-offer'),
  'ReturnToGameDock',
  { fallback: () => null }
);

function ReturnToGameDock(): JSX.Element {
  const { game } = useUnfinishedGame();
  return (
    <Show when={game() !== null}>
      <DeferredReturnToGameDock />
    </Show>
  );
}

const MultiplayerLinkScreen = deferredComponent(
  MULTIPLAYER_LINK_SCREEN.load,
  'MultiplayerLinkScreen'
);

export type MultiplayerRulesSource = TurnGames | (() => Promise<TurnGames>);

function RegisteredGameLink(props: { rules: TurnGames }): JSX.Element {
  const params = useLocalSearchParams<{ gameId?: string }>();
  const gameId = () => {
    const id = params().gameId;
    return id !== undefined && props.rules.offers(id, 'matchmaking')
      ? id
      : undefined;
  };
  return (
    <Show
      when={gameId()}
      keyed
      fallback={
        <MultiplayerLinkScreenView
          status="unavailable"
          onRetry={() => undefined}
          onGoToSpaces={() => undefined}
        />
      }
    >
      {(id) => <MultiplayerLinkScreen gameId={id} />}
    </Show>
  );
}

function createMatchProfileSlots(loadRules: () => Promise<TurnGames>) {
  const ProfileMatchActivity = deferredComponent(
    async () => {
      const [, loaded] = await Promise.all([
        loadRules(),
        PROFILE_MATCH_ACTIVITY.load(),
      ]);
      return loaded;
    },
    'ProfileMatchActivity',
    { fallback: () => <MatchActivityPlaceholder /> }
  );
  const ProfileMatchLeaderboard = deferredComponent(
    async () => {
      const [, loaded] = await Promise.all([
        loadRules(),
        PROFILE_MATCH_LEADERBOARD.load(),
      ]);
      return loaded;
    },
    'ProfileMatchLeaderboard',
    { fallback: () => <MatchLeaderboardSectionPlaceholder /> }
  );
  return {
    matchActivity: (userId?: string) => (
      <ProfileMatchActivity userId={userId} />
    ),
    leaderboard: (userId?: string) => (
      <ProfileMatchLeaderboard userId={userId} />
    ),
    gameArt: (gameId: string) => <ProfileGameArt gameId={gameId} />,
  };
}

export function createMultiplayerLinkClient(rules: MultiplayerRulesSource) {
  const loadRules =
    typeof rules === 'function' ? rules : () => Promise.resolve(rules);
  const Route =
    typeof rules === 'function'
      ? deferredComponent(async () => {
          const [loadedRules] = await Promise.all([
            loadRules(),
            MULTIPLAYER_LINK_SCREEN.load(),
          ]);
          return {
            default: () => <RegisteredGameLink rules={loadedRules} />,
          };
        })
      : () => <RegisteredGameLink rules={rules} />;
  const matchProfile = createMatchProfileSlots(loadRules);
  return defineSubClient({
    name: 'multiplayer-link',
    routes: [
      {
        path: MULTIPLAYER_LINK_ROUTE,
        component: Route,
      },
    ],
    chrome: (props) => (
      <SpaceOfferProvider offer={ReturnToGameInSpace}>
        <ProfileScreenSlotsProvider value={matchProfile}>
          {props.children}
        </ProfileScreenSlotsProvider>
      </SpaceOfferProvider>
    ),
    tabsDock: ReturnToGameDock,
  });
}
