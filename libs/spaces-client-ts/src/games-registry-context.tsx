import type { GameClientDefinition } from '@libs/spaces-shared-ts/game';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  type ParentProps,
  untrack,
  useContext,
} from 'solid-js';

const GamesRegistryContext = createContext<
  Accessor<readonly GameClientDefinition[]>
>(() => []);

export type GamesRegistryProviderProps = {
  /** Game client definitions, registered at the composition root. */
  readonly value: readonly GameClientDefinition[];
  readonly children: JSX.Element;
};

/**
 * Provides the set of games available inside a space. Wrap the app shell
 * once at the composition root (`apps/product-client-ts/src/app.tsx`) — the
 * spaces UI then reads the registry without `@libs/spaces` knowing
 * anything about specific games.
 */
export function GamesRegistryProvider(
  props: ParentProps<GamesRegistryProviderProps>
): JSX.Element {
  const value = untrack(() => props.value);
  return (
    <GamesRegistryContext value={() => value}>
      {props.children}
    </GamesRegistryContext>
  );
}

export function useGamesRegistry(): readonly GameClientDefinition[] {
  return useContext(GamesRegistryContext)();
}
