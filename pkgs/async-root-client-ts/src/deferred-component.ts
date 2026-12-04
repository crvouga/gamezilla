import { registerDeferred } from '@pkgs/async-root-shared-ts/deferred';
import type { JSX } from '@solidjs/web';
import {
  type Component,
  createComponent,
  createContext,
  createSignal,
  lazy,
  Show,
  useContext,
} from 'solid-js';

/**
 * When provided, `deferredComponent` never blocks a router transition while its
 * chunk downloads: navigation commits immediately and renders this fallback
 * until the module arrives (or propagates load errors to the error boundary).
 */
export const DeferredFallback = createContext<(() => JSX.Element) | null>(null);

type AnyComponent = Component<Record<string, unknown>>;

type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly component: AnyComponent }
  | { readonly kind: 'error'; readonly error: unknown };

function isComponent(value: unknown): value is AnyComponent {
  return typeof value === 'function';
}

type ModuleCache = {
  readonly getResolved: () => AnyComponent | undefined;
  readonly ensureLoaded: () => Promise<Record<string, AnyComponent>>;
  readonly lazyComponent: AnyComponent & {
    preload: () => Promise<Record<string, AnyComponent>>;
  };
};

function createModuleCache(
  load: () => Promise<Record<string, unknown>>,
  key: string
): ModuleCache {
  let resolved: AnyComponent | undefined;
  let pending: Promise<Record<string, AnyComponent>> | undefined;

  const ensureLoaded = (): Promise<Record<string, AnyComponent>> => {
    if (resolved !== undefined) {
      return Promise.resolve({ [key]: resolved });
    }
    pending ??= load().then(
      (mod) => {
        const loaded = mod[key];
        if (!isComponent(loaded)) {
          throw new Error(`Deferred module missing export "${key}"`);
        }
        resolved = loaded;
        return { [key]: loaded };
      },
      (error: unknown) => {
        pending = undefined;
        throw error;
      }
    );
    return pending;
  };

  const lazyComponent = lazy(ensureLoaded, { export: key });
  registerDeferred(() => lazyComponent.preload());
  return {
    getResolved: () => resolved,
    ensureLoaded,
    lazyComponent,
  };
}

function renderNonBlocking(
  cache: ModuleCache,
  props: Record<string, unknown>,
  fallback: () => JSX.Element
): JSX.Element {
  const [state, setState] = createSignal<LoadState>({ kind: 'loading' });
  void cache.ensureLoaded().then(
    () => {
      const component = cache.getResolved();
      if (component !== undefined) {
        setState({ kind: 'ready', component });
      }
    },
    (error: unknown) => {
      setState({ kind: 'error', error });
    }
  );
  return Show<AnyComponent, (component: AnyComponent) => JSX.Element>({
    keyed: true,
    get when() {
      const current = state();
      if (current.kind === 'error') throw current.error;
      return current.kind === 'ready' ? current.component : undefined;
    },
    get fallback() {
      return fallback();
    },
    children: (component) => createComponent(component, props),
  });
}

export function deferredComponent<T extends Component<never>>(
  load: () => Promise<{ readonly default: T }>
): T;
export function deferredComponent<
  M extends Record<string, unknown>,
  K extends keyof M & string,
>(load: () => Promise<M>, exportName: K): M[K];
export function deferredComponent(
  load: () => Promise<Record<string, unknown>>,
  exportName?: string
): unknown {
  const cache = createModuleCache(load, exportName ?? 'default');
  return (props: Record<string, unknown>): JSX.Element => {
    const resolved = cache.getResolved();
    if (resolved !== undefined) {
      return createComponent(resolved, props);
    }
    const fallback = useContext(DeferredFallback);
    if (fallback === null) {
      return createComponent(cache.lazyComponent, props);
    }
    return renderNonBlocking(cache, props, fallback);
  };
}
