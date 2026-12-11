import type {
  GameClientDefinition,
  GameDefinition,
} from '@libs/spaces-shared-ts/game';
import { deferredModule } from '@pkgs/async-root-client-ts/deferred-component';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { GameSensoryProvider } from '@pkgs/game-sensory-client-ts/game-sound-theme';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { useRandom } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal } from 'solid-js';
import { GamesRegistryProvider } from './games-registry-context';
import type { SpaceRoomModule } from './space-module-context';
import { SpaceModuleProvider } from './space-module-context';

const SPACE_ROOM_COMPOSER = deferredModule(
  () => import('@libs/spaces-shared-ts/load-game-plugins')
);

export const preloadSpaceRoomComposer = SPACE_ROOM_COMPOSER.load;

export type GamesBootstrapFromPluginsProps = {
  readonly games: readonly GameDefinition[];
  readonly clients: readonly GameClientDefinition[];
  readonly ready?: boolean | undefined;
  readonly children: JSX.Element;
};

function useSpaceRoomComposer(ready: () => boolean) {
  type Composer = NonNullable<ReturnType<typeof SPACE_ROOM_COMPOSER.peek>>;
  const [composer, setComposer] = createSignal<
    Composer | { error: unknown } | undefined
  >(SPACE_ROOM_COMPOSER.peek());
  createEffect(ready, (ready) => {
    if (!ready) return;
    const cached = SPACE_ROOM_COMPOSER.peek();
    if (cached !== undefined) {
      setComposer(cached);
      return;
    }
    let active = true;
    void preloadSpaceRoomComposer().then(
      (loaded) => {
        if (active) setComposer(loaded);
      },
      (error: unknown) => {
        if (active) setComposer({ error });
      }
    );
    return () => {
      active = false;
    };
  });
  return composer;
}

/**
 * Composition-root component that provides the composed `SpaceModule` and
 * client games registry from an eager or deferred {@link GAME_DEFINITIONS} registry.
 */
export function GamesBootstrapFromPlugins(
  props: GamesBootstrapFromPluginsProps
): JSX.Element {
  const clock = useClock();
  const random = useRandom();
  const composer = useSpaceRoomComposer(() => props.ready !== false);
  const spaceRoomModule = createMemo<SpaceRoomModule | undefined>(() => {
    const loaded = composer();
    if (props.ready === false || loaded === undefined) return undefined;
    if ('error' in loaded) throw loaded.error;
    return loaded.composeSpaceRoomModule(props.games, {
      now: clock.now,
      random,
      authority: false,
    });
  });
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
