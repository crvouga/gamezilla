import type {
  GameClientDefinition,
  GameDefinition,
} from '@libs/spaces-shared-ts/game';
import { composeSpaceRoomModule } from '@libs/spaces-shared-ts/load-game-plugins';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { GameSensoryProvider } from '@pkgs/game-sensory-client-ts/game-sound-theme';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { useRandom } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { GamesRegistryProvider } from './games-registry-context';
import type { SpaceRoomModule } from './space-module-context';
import { SpaceModuleProvider } from './space-module-context';

export type GamesBootstrapFromPluginsProps = {
  readonly games: readonly GameDefinition[];
  readonly clients: readonly GameClientDefinition[];
  readonly ready?: boolean | undefined;
  readonly children: JSX.Element;
};

/**
 * Composition-root component that provides the composed `SpaceModule` and
 * client games registry from an eager or deferred {@link GAME_DEFINITIONS} registry.
 */
export function GamesBootstrapFromPlugins(
  props: GamesBootstrapFromPluginsProps
): JSX.Element {
  const clock = useClock();
  const random = useRandom();
  const spaceRoomModule = createMemo<SpaceRoomModule | undefined>(() =>
    props.ready === false
      ? undefined
      : composeSpaceRoomModule(props.games, {
          now: clock.now,
          random,
          authority: false,
        })
  );
  const rules = createMemo(() =>
    createTurnGames(
      props.games.flatMap((game) =>
        game.registration === undefined ? [] : [game.registration]
      )
    )
  );
  const presentations = createMemo(() =>
    props.clients.flatMap((client) =>
      client.presentation === undefined ? [] : [client.presentation]
    )
  );

  return (
    <SpaceModuleProvider value={spaceRoomModule}>
      <GamesRegistryProvider value={props.clients}>
        <TurnGamesProvider rules={rules()} presentations={presentations()}>
          <GameSensoryProvider>{props.children}</GameSensoryProvider>
        </TurnGamesProvider>
      </GamesRegistryProvider>
    </SpaceModuleProvider>
  );
}
