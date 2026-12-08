import type { JSX } from '@solidjs/web';
import {
  createContext,
  createSignal,
  onCleanup,
  untrack,
  useContext,
} from 'solid-js';
import type { GamesBootstrapFromPluginsProps } from './games-bootstrap-from-plugins';
import { GamesBootstrapFromPlugins } from './games-bootstrap-from-plugins';

const EnsureGamesLoadedContext = createContext<() => void>(() => undefined);

export function useEnsureGamesLoaded(): () => void {
  return useContext(EnsureGamesLoadedContext);
}

export type GameRegistry = Pick<
  GamesBootstrapFromPluginsProps,
  'games' | 'clients'
>;

export type DeferredGameRegistry = {
  readonly current: () => GameRegistry | null;
  readonly load: () => Promise<GameRegistry>;
  readonly subscribe: (listener: () => void) => () => void;
};

export type GameRegistrySource = GameRegistry | DeferredGameRegistry;

export function isDeferredGameRegistry(
  source: GameRegistrySource
): source is DeferredGameRegistry {
  return 'load' in source;
}

export function createDeferredGameRegistry(
  loadRegistry: () => Promise<GameRegistry>
): DeferredGameRegistry {
  let resolved: GameRegistry | null = null;
  let pending: Promise<GameRegistry> | null = null;
  const listeners = new Set<() => void>();
  const load = (): Promise<GameRegistry> => {
    if (resolved !== null) return Promise.resolve(resolved);
    pending ??= loadRegistry().then(
      (registry) => {
        resolved = registry;
        for (const listener of listeners) listener();
        return registry;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      }
    );
    return pending;
  };
  return {
    current: () => resolved,
    load,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The composition root supplies the registry eagerly or via a deferred loader. */
export function AppGamesProvider(props: {
  readonly registry: GameRegistrySource;
  readonly children: JSX.Element;
}): JSX.Element {
  const source = untrack(() => props.registry);
  if (!isDeferredGameRegistry(source)) {
    return (
      <GamesBootstrapFromPlugins games={source.games} clients={source.clients}>
        {props.children}
      </GamesBootstrapFromPlugins>
    );
  }
  const [loaded, setLoaded] = createSignal<GameRegistry | null>(
    source.current()
  );
  onCleanup(source.subscribe(() => setLoaded(source.current())));
  const ensureLoaded = (): void => {
    void source.load().catch(() => undefined);
  };
  return (
    <EnsureGamesLoadedContext value={ensureLoaded}>
      <GamesBootstrapFromPlugins
        games={loaded()?.games ?? []}
        clients={loaded()?.clients ?? []}
        ready={loaded() !== null}
      >
        {props.children}
      </GamesBootstrapFromPlugins>
    </EnsureGamesLoadedContext>
  );
}
