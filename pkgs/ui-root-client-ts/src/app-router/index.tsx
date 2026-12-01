import type { Href, HrefObject } from '@pkgs/ui-root-shared-ts/href';
import { hrefToPath, normalizePath } from '@pkgs/ui-root-shared-ts/href';
import {
  useBeforeLeave,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createSignal,
  untrack,
  useContext,
} from 'solid-js';
import {
  useConfirmNavigation,
  usePendingNavigation,
} from '../pending-navigation';
import { PendingNavigationProvider } from '../pending-navigation-provider/index';
import { ScreenKeyContext, screenScrollMemory } from '../scroll';

import { DeviceBackContext, prepareDeviceBack } from './device-back';

export { useDeviceBack } from './device-back';

export type AppRouter = {
  push: (href: Href | HrefObject) => void;
  replace: (href: Href | HrefObject) => void;
  back: () => void;
  canGoBack: () => boolean;
};

const AppRouterContext = createContext<AppRouter | null>(null);
function screenKeyAt(address: {
  readonly pathname: string;
  readonly search: string;
}): string {
  return `${normalizePath(address.pathname)}${address.search}`;
}

function screenKeyOf(path: string): string {
  return path.split('#')[0] ?? path;
}

type NavigationStateStore = {
  readonly read: (key: string) => string | undefined;
  readonly write: (key: string, value: string | undefined) => void;
};

const NavigationStateContext = createContext<NavigationStateStore | null>(null);

export type NavigationState = {
  readonly value: Accessor<string | undefined>;
  readonly set: (value: string | undefined) => void;
};

export function useNavigationState(key: string): NavigationState {
  const store = useContext(NavigationStateContext);
  const [held, setHeld] = createSignal<string | undefined>(undefined);
  if (store === null) return { value: held, set: setHeld };
  return {
    value: () => store.read(key),
    set: (next) => store.write(key, next),
  };
}

function createAddressNavigationState(
  address: {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
  },
  go: (to: string, options: { replace: boolean; scroll: boolean }) => void
): NavigationStateStore {
  let pendingSearch: string | null = null;
  createEffect(
    () => address.search,
    () => {
      pendingSearch = null;
    }
  );
  return {
    read: (key) => new URLSearchParams(address.search).get(key) ?? undefined,
    write: (key, value) => {
      const current = pendingSearch ?? address.search.replace(/^\?/, '');
      const query = new URLSearchParams(current);
      if (value === undefined) query.delete(key);
      else query.set(key, value);
      const search = query.toString();
      if (search === current) return;
      pendingSearch = search;
      const to = `${address.pathname}${search === '' ? '' : `?${search}`}${address.hash}`;
      screenScrollMemory.forget(screenKeyOf(to));
      go(to, { replace: true, scroll: false });
    },
  };
}

export type AppRouterProviderProps = {
  readonly documentHistory?: boolean | undefined;
  readonly children: JSX.Element;
};

function RoutedAppRouter(props: AppRouterProviderProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = usePendingNavigation();
  const confirmNavigation = useConfirmNavigation();
  let confirmed = false;
  const go = (
    to: string | number,
    options?: { replace: boolean; scroll?: boolean }
  ): void => {
    confirmed = true;
    try {
      navigate(to, options);
    } finally {
      confirmed = false;
    }
  };
  let deviceBack: (() => void) | undefined;
  let poppingFromApp = false;
  createEffect(
    () => location.pathname,
    () => {
      poppingFromApp = false;
    }
  );
  useBeforeLeave((event) => {
    if (typeof event.to === 'number' && event.to < 0) {
      if (poppingFromApp) {
        poppingFromApp = false;
        return;
      }
      if (deviceBack && !event.defaultPrevented) {
        event.preventDefault();
        deviceBack();
        return;
      }
    }
    if (confirmed || event.defaultPrevented || !navigation?.blocked()) return;
    event.preventDefault();
    navigation.request(() => event.retry(true));
  });
  let depth = 0;
  const [canGoBack, setCanGoBack] = createSignal(false);
  const moveDepth = (delta: number): void => {
    depth += delta;
    setCanGoBack(depth > 0);
  };
  const router: AppRouter = {
    push(href) {
      const path = normalizePath(hrefToPath(href));
      if (path === `${location.pathname}${location.search}${location.hash}`)
        return;
      confirmNavigation(() => {
        screenScrollMemory.forget(screenKeyOf(path));
        go(path);
        moveDepth(1);
      });
    },
    replace(href) {
      const path = normalizePath(hrefToPath(href));
      confirmNavigation(() => {
        screenScrollMemory.forget(screenKeyOf(path));
        go(path, { replace: true });
      });
    },
    back() {
      if (depth === 0) return;
      confirmNavigation(() => {
        moveDepth(-1);
        poppingFromApp = true;
        go(-1);
      });
    },
    canGoBack,
  };
  const navigationState = createAddressNavigationState(location, go);
  const register = (handler: () => void, fallback: string): (() => void) => {
    if (depth === 0 && props.documentHistory) {
      prepareDeviceBack(fallback);
      moveDepth(1);
    }
    deviceBack = handler;
    return () => {
      if (deviceBack === handler) deviceBack = undefined;
    };
  };
  return (
    <DeviceBackContext value={register}>
      <AppRouterContext value={router}>
        <ScreenKeyContext value={() => screenKeyAt(location)}>
          <NavigationStateContext value={navigationState}>
            {props.children}
          </NavigationStateContext>
        </ScreenKeyContext>
      </AppRouterContext>
    </DeviceBackContext>
  );
}

/**
 * Routing seam for the design system and sub libs: a small `AppRouter`
 * facade over `@solidjs/router` so screens never import the router directly.
 *
 * `canGoBack` is tracked by this facade (SPA history depth since the app
 * mounted) so "back" only pops entries this app pushed; otherwise callers
 * `replace` to a fallback (see `useBreadcrumbNav`).
 */
export function AppRouterProvider(props: AppRouterProviderProps): JSX.Element {
  return (
    <PendingNavigationProvider>
      <RoutedAppRouter documentHistory={props.documentHistory}>
        {props.children}
      </RoutedAppRouter>
    </PendingNavigationProvider>
  );
}

type StaticRouterProps = {
  readonly router: AppRouter;
  readonly children: JSX.Element;
};

function StaticRouterContext(props: StaticRouterProps): JSX.Element {
  const router = untrack(() => props.router);
  const confirmNavigation = useConfirmNavigation();
  const guarded: AppRouter = {
    push: (href) => confirmNavigation(() => router.push(href)),
    replace: (href) => confirmNavigation(() => router.replace(href)),
    back: () => confirmNavigation(router.back),
    canGoBack: router.canGoBack,
  };
  return <AppRouterContext value={guarded}>{props.children}</AppRouterContext>;
}

export function StaticAppRouterProvider(props: StaticRouterProps): JSX.Element {
  return (
    <PendingNavigationProvider>
      <StaticRouterContext router={props.router}>
        {props.children}
      </StaticRouterContext>
    </PendingNavigationProvider>
  );
}

export function useOptionalRouter(): AppRouter | undefined {
  return useContext(AppRouterContext) ?? undefined;
}

export function useRouter(): AppRouter {
  const router = useOptionalRouter();
  if (router === undefined) {
    throw new Error('useRouter: AppRouterProvider missing');
  }
  return router;
}

export function usePathname(): Accessor<string> {
  const location = useLocation();
  return () => normalizePath(location.pathname);
}

export function useLocalSearchParams<
  T extends Record<string, string | undefined> = Record<
    string,
    string | undefined
  >,
>(): Accessor<T> {
  const params = useParams();
  const [search] = useSearchParams();
  return () => {
    const out: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(search)) {
      out[key] = Array.isArray(value) ? value[0] : value;
    }
    for (const [key, value] of Object.entries(params)) out[key] = value;
    return out as T;
  };
}
