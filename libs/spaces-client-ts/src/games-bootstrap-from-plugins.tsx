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
import { untrack } from 'solid-js';
import { GamesRegistryProvider } from './games-registry-context';
import type { SpaceRoomModule } from './space-module-context';
import { SpaceModuleProvider } from './space-module-context';

export type GamesBootstrapFromPluginsProps = {
  readonly games: readonly GameDefinition[];
  readonly clients: readonly GameClientDefinition[];
  readonly children: JSX.Element;
};

/**
 * Composition-root component that provides the composed `SpaceModule` and
 * client games registry from an eager {@link GAME_DEFINITIONS} registry.
 */
export function GamesBootstrapFromPlugins(
  props: GamesBootstrapFromPluginsProps
): JSX.Element {
  const clock = useClock();
  const random = useRandom();
  const games = untrack(() => props.games);
  const clients = untrack(() => props.clients);
  const spaceRoomModule: SpaceRoomModule = composeSpaceRoomModule(games, {
    now: clock.now,
    random,
    authority: false,
  });

  return (
    <SpaceModuleProvider value={spaceRoomModule}>
      <GamesRegistryProvider value={clients}>
        <TurnGamesProvider
          rules={createTurnGames(
            games.flatMap((game) =>
              game.registration === undefined ? [] : [game.registration]
            )
          )}
          presentations={clients.flatMap((client) =>
            client.presentation === undefined ? [] : [client.presentation]
          )}
        >
          <GameSensoryProvider>{props.children}</GameSensoryProvider>
        </TurnGamesProvider>
      </GamesRegistryProvider>
    </SpaceModuleProvider>
  );
}
