import type { SpaceModule } from '@libs/spaces-shared-ts/space-module';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { type Accessor, untrack } from 'solid-js';

export type SpaceRoomModule = SpaceModule;

const SpaceModuleContext =
  defineContext<Accessor<SpaceRoomModule | undefined>>('SpaceModule');

export type SpaceModuleProviderProps = {
  /** Composed `SpaceModule`, built by the composition root via `createSpaceModule(name, games)`. */
  readonly value: SpaceRoomModule | Accessor<SpaceRoomModule | undefined>;
  readonly children: JSX.Element;
};

/**
 * Provides the composed `SpaceModule` to every component that needs to open
 * a {@link Room}. Mount at the composition root with the constructed module:
 *
 * ```tsx
 * <SpaceModuleProvider value={createSpaceModule(name, [chessGameShared])}>
 *   ...
 * </SpaceModuleProvider>
 * ```
 *
 * Keeps `@libs/spaces` ignorant of any specific game and lets the
 * composition root own the full game registry.
 */
export function SpaceModuleProvider(
  props: SpaceModuleProviderProps
): JSX.Element {
  const read: Accessor<SpaceRoomModule | undefined> = () =>
    typeof props.value === 'function' ? props.value() : props.value;
  return (
    <SpaceModuleContext.Provider value={read}>
      {props.children}
    </SpaceModuleContext.Provider>
  );
}

export function useSpaceModule(): SpaceRoomModule {
  const current = untrack(SpaceModuleContext.use());
  if (current === undefined) {
    throw new Error('SpaceModule is not loaded yet');
  }
  return current;
}

export function useOptionalSpaceModule(): SpaceRoomModule | undefined {
  return SpaceModuleContext.useOptional()?.();
}

export function useSpaceModuleReady(): Accessor<boolean> {
  const read = SpaceModuleContext.useOptional();
  return () => read?.() !== undefined;
}
