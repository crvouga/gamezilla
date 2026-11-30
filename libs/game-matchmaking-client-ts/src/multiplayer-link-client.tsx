import { MULTIPLAYER_LINK_ROUTE } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import { ProfileScreenSlotsProvider } from '@libs/profile-client-ts/profile-screen-slots';
import { SpaceOfferProvider } from '@libs/spaces-client-ts/space-offer-context';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { MultiplayerLinkScreenView } from './multiplayer-link-screen-view';
import { ReturnToGameDock, ReturnToGameInSpace } from './return-to-game-offer';

const MultiplayerLinkScreen = deferredComponent(
  () => import('./multiplayer-link-screen'),
  'MultiplayerLinkScreen'
);

const ProfileMatchActivity = deferredComponent(
  () => import('./profile-match-activity'),
  'ProfileMatchActivity'
);
const ProfileMatchLeaderboard = deferredComponent(
  () => import('./profile-match-leaderboard'),
  'ProfileMatchLeaderboard'
);
const matchProfile = {
  matchActivity: () => <ProfileMatchActivity />,
  leaderboard: () => <ProfileMatchLeaderboard />,
};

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
/**
 * One route keeps existing game links stable and admits only games offering
 * matchmaking. The way back to an unfinished game, custom or matched, rides
 * along: docked above the tabs, and offered over every space.
 */
export function createMultiplayerLinkClient(rules: TurnGames) {
  return defineSubClient({
    name: 'multiplayer-link',
    routes: [
      {
        path: MULTIPLAYER_LINK_ROUTE,
        component: () => <RegisteredGameLink rules={rules} />,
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
