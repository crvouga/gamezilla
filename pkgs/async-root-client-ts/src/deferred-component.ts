import {
  deferredModule,
  isDeferredDownloadError,
  registerDeferred,
} from '@pkgs/async-root-shared-ts/deferred';

export { deferredModule, isDeferredDownloadError };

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

export const DeferredFallback = createContext<(() => JSX.Element) | null>(null);

type AnyComponent = Component<Record<string, unknown>>;
type Preload = { readonly preload: () => Promise<unknown> };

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

export type DeferredComponentOptions = {
  readonly fallback?: (() => JSX.Element) | undefined;
};

export function deferredComponent<T extends Component<never>>(
  load: () => Promise<{ readonly default: T }>,
  options?: DeferredComponentOptions
): T & Preload;
export function deferredComponent<
  M extends Record<string, unknown>,
  K extends keyof M & string,
>(
  load: () => Promise<M>,
  exportName: K,
  options?: DeferredComponentOptions
): M[K] & Preload;
export function deferredComponent(
  load: () => Promise<Record<string, unknown>>,
  exportNameOrOptions?: string | DeferredComponentOptions,
  maybeOptions?: DeferredComponentOptions
): unknown {
  const exportName =
    typeof exportNameOrOptions === 'string' ? exportNameOrOptions : 'default';
  const options =
    typeof exportNameOrOptions === 'string'
      ? maybeOptions
      : exportNameOrOptions;
  const cache = createModuleCache(load, exportName);
  const render = (props: Record<string, unknown>): JSX.Element => {
    const resolved = cache.getResolved();
    if (resolved !== undefined) {
      return createComponent(resolved, props);
    }
    const fallback = options?.fallback ?? useContext(DeferredFallback);
    if (fallback === null) {
      return createComponent(cache.lazyComponent, props);
    }
    return renderNonBlocking(cache, props, fallback);
  };
  return Object.assign(render, { preload: cache.ensureLoaded });
}
