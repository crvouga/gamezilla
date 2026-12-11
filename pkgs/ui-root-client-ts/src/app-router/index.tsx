import type { Href, HrefObject } from '@pkgs/ui-root-shared-ts/href';
import { hrefToPath, normalizePath } from '@pkgs/ui-root-shared-ts/href';
import type { BeforeLeaveEventArgs } from '@solidjs/router';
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
  createMemo,
  createSignal,
  untrack,
  useContext,
} from 'solid-js';
import {
  PendingNavigationProvider,
  useConfirmNavigation,
  usePendingNavigation,
} from '../pending-navigation';
import {
  createScrollMemory,
  REMEMBERED_SCREEN_SCROLLS,
  ScreenKeyContext,
  type ScrollMemory,
  ScrollMemoryContext,
} from '../scroll';

import {
  armDeviceBackBuffer,
  DeviceBackContext,
  prepareDeviceBack,
} from './device-back';

export { useDeviceBack } from './device-back';

export type AppRouter = {
  push: (href: Href | HrefObject) => void;
  replace: (href: Href | HrefObject) => void;
  back: () => void;
  canGoBack: () => boolean;
  readonly currentHref?: () => string;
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
  go: (to: string, options: { replace: boolean; scroll: boolean }) => void,
  scrollMemory: ScrollMemory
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
      scrollMemory.forget(screenKeyOf(to));
      go(to, { replace: true, scroll: false });
    },
  };
}

export type AppRouterProviderProps = {
  readonly documentHistory?: boolean | undefined;
  readonly children: JSX.Element;
};

type DeviceBackRegister = (handler: () => void, fallback: string) => () => void;

type GoOptions = { replace: boolean; scroll?: boolean };

type HistoryCursor = {
  confirmed: boolean;
  poppingFromApp: boolean;
  deviceBack: (() => void) | undefined;
  depth: number;
  buffered: number;
  skipBuffer: () => void;
};

function skipBufferOnLeave(
  event: BeforeLeaveEventArgs,
  cursor: HistoryCursor
): void {
  if (event.to === -1 && cursor.depth > 0 && cursor.buffered === cursor.depth)
    cursor.skipBuffer();
}

function leaveGuard(
  event: BeforeLeaveEventArgs,
  cursor: HistoryCursor,
  navigation: ReturnType<typeof usePendingNavigation>
): void {
  if (typeof event.to === 'number' && event.to < 0) {
    if (cursor.poppingFromApp) {
      cursor.poppingFromApp = false;
      return;
    }
    if (cursor.deviceBack && !event.defaultPrevented) {
      event.preventDefault();
      cursor.deviceBack();
      return;
    }
  }
  if (cursor.confirmed || event.defaultPrevented || !navigation?.blocked()) {
    skipBufferOnLeave(event, cursor);
    return;
  }
  event.preventDefault();
  navigation.request(() => event.retry(true));
}

type AppRouterParts = {
  readonly location: ReturnType<typeof useLocation>;
  readonly go: (to: string | number, options?: GoOptions) => void;
  readonly confirmNavigation: ReturnType<typeof useConfirmNavigation>;
  readonly cursor: HistoryCursor;
  readonly moveDepth: (delta: number) => void;
  readonly canGoBack: Accessor<boolean>;
  readonly scrollMemory: ScrollMemory;
};

function createAppRouter(parts: AppRouterParts): AppRouter {
  const { location, go, confirmNavigation, cursor, scrollMemory } = parts;
  return {
    push(href) {
      const path = normalizePath(hrefToPath(href));
      if (path === `${location.pathname}${location.search}${location.hash}`)
        return;
      confirmNavigation(() => {
        scrollMemory.forget(screenKeyOf(path));
        go(path);
        parts.moveDepth(1);
      });
    },
    replace(href) {
      const path = normalizePath(hrefToPath(href));
      confirmNavigation(() => {
        scrollMemory.forget(screenKeyOf(path));
        go(path, { replace: true });
      });
    },
    back() {
      if (cursor.depth === 0) return;
      const steps = cursor.buffered === cursor.depth ? 2 : 1;
      confirmNavigation(() => {
        parts.moveDepth(-steps);
        cursor.poppingFromApp = true;
        go(-steps);
      });
    },
    canGoBack: parts.canGoBack,
    currentHref: () =>
      `${normalizePath(location.pathname)}${location.search}${location.hash}`,
  };
}

function registerDeviceBack(
  cursor: HistoryCursor,
  moveDepth: (delta: number) => void,
  options: { readonly documentHistory?: boolean | undefined }
): DeviceBackRegister {
  return (handler, fallback) => {
    if (options.documentHistory) {
      if (cursor.depth === 0) {
        prepareDeviceBack(fallback);
        moveDepth(1);
      }
      if (cursor.buffered !== cursor.depth) {
        armDeviceBackBuffer();
        moveDepth(1);
        cursor.buffered = cursor.depth;
      }
    }
    cursor.deviceBack = handler;
    return () => {
      if (cursor.deviceBack === handler) cursor.deviceBack = undefined;
    };
  };
}

function createRouterRuntime(props: AppRouterProviderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = usePendingNavigation();
  const confirmNavigation = useConfirmNavigation();
  const cursor: HistoryCursor = {
    confirmed: false,
    poppingFromApp: false,
    deviceBack: undefined,
    depth: 0,
    buffered: 0,
    skipBuffer: () => undefined,
  };
  const go = (to: string | number, options?: GoOptions): void => {
    cursor.confirmed = true;
    try {
      navigate(to, options);
    } finally {
      cursor.confirmed = false;
    }
  };
  createEffect(
    () => location.pathname,
    () => {
      cursor.poppingFromApp = false;
    }
  );
  useBeforeLeave((event) => leaveGuard(event, cursor, navigation));
  const [canGoBack, setCanGoBack] = createSignal(false);
  const moveDepth = (delta: number): void => {
    cursor.depth += delta;
    if (cursor.depth < cursor.buffered) cursor.buffered = 0;
    setCanGoBack(cursor.depth > 0);
  };
  cursor.skipBuffer = () => {
    moveDepth(-2);
    window.history.go(-1);
  };
  const scrollMemory = createScrollMemory(REMEMBERED_SCREEN_SCROLLS);
  const router = createAppRouter({
    location,
    go,
    confirmNavigation,
    cursor,
    moveDepth,
    canGoBack,
    scrollMemory,
  });
  const navigationState = createAddressNavigationState(
    location,
    go,
    scrollMemory
  );
  const register = registerDeviceBack(cursor, moveDepth, props);
  return { router, navigationState, register, scrollMemory, location };
}

function RoutedAppRouter(props: AppRouterProviderProps): JSX.Element {
  const { router, navigationState, register, scrollMemory, location } =
    createRouterRuntime(props);
  return (
    <DeviceBackContext value={register}>
      <AppRouterContext value={router}>
        <ScrollMemoryContext value={scrollMemory}>
          <ScreenKeyContext value={() => screenKeyAt(location)}>
            <NavigationStateContext value={navigationState}>
              {props.children}
            </NavigationStateContext>
          </ScreenKeyContext>
        </ScrollMemoryContext>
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
    ...(router.currentHref === undefined
      ? {}
      : { currentHref: router.currentHref }),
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
  return createMemo(() => normalizePath(location.pathname));
}

export function useLocalSearchParams<
  T extends Record<string, string | undefined> = Record<
    string,
    string | undefined
  >,
>(): Accessor<T> {
  const params = useParams<T>();
  const [search] = useSearchParams();
  return () => {
    const firstValues: Record<string, string | undefined> = Object.fromEntries(
      Object.entries(search).map(
        ([key, value]): [string, string | undefined] => [
          key,
          Array.isArray(value) ? value[0] : value,
        ]
      )
    );
    return { ...firstValues, ...params };
  };
}
