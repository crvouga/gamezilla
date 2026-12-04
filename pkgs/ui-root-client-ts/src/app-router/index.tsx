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
  useConfirmNavigation,
  usePendingNavigation,
} from '../pending-navigation';
import { PendingNavigationProvider } from '../pending-navigation-provider/index';
import { ScreenKeyContext, screenScrollMemory } from '../scroll';
import {
  cancelActiveViewTransition,
  type NavigationTransitionKind,
  runViewTransition,
  type ViewTransitionMetric,
} from '../view-transition';

import { DeviceBackContext, prepareDeviceBack } from './device-back';

export { useDeviceBack } from './device-back';

export type AppRouterReplaceOptions = {
  readonly transition?: 'backward' | 'none' | undefined;
};

export type AppRouter = {
  push: (href: Href | HrefObject) => void;
  replace: (href: Href | HrefObject, options?: AppRouterReplaceOptions) => void;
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
  readonly transitions?: boolean | undefined;
  readonly tabPaths?: readonly string[] | undefined;
  readonly onTransitionMetric?:
    | ((metric: ViewTransitionMetric) => void)
    | undefined;
  readonly children: JSX.Element;
};

type DeviceBackRegister = (handler: () => void, fallback: string) => () => void;

type GoOptions = { replace: boolean; scroll?: boolean };

type HistoryCursor = {
  confirmed: boolean;
  poppingFromApp: boolean;
  deviceBack: (() => void) | undefined;
  depth: number;
};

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
    if (!event.defaultPrevented) {
      cancelActiveViewTransition();
    }
  }
  if (cursor.confirmed || event.defaultPrevented || !navigation?.blocked())
    return;
  event.preventDefault();
  navigation.request(() => event.retry(true));
}

function pathnameOf(path: string): string {
  const withoutHash = path.split('#')[0] ?? path;
  const withoutSearch = withoutHash.split('?')[0] ?? withoutHash;
  return normalizePath(withoutSearch);
}

function classifyPushTransition(
  fromPathname: string,
  toPath: string,
  tabPaths: ReadonlySet<string>
): NavigationTransitionKind {
  const from = normalizePath(fromPathname);
  const to = pathnameOf(toPath);
  if (from === to) return 'none';
  if (tabPaths.has(to)) return 'tab';
  return 'forward';
}

function classifyReplaceTransition(
  fromPathname: string,
  toPath: string,
  options: AppRouterReplaceOptions | undefined
): NavigationTransitionKind {
  if (options?.transition !== 'backward') return 'replace';
  return normalizePath(fromPathname) === pathnameOf(toPath)
    ? 'none'
    : 'backward';
}

type AppRouterParts = {
  readonly location: ReturnType<typeof useLocation>;
  readonly go: (to: string | number, options?: GoOptions) => void;
  readonly runTransition: (
    kind: NavigationTransitionKind,
    change: () => void
  ) => void;
  readonly tabPaths: () => ReadonlySet<string>;
  readonly confirmNavigation: ReturnType<typeof useConfirmNavigation>;
  readonly cursor: HistoryCursor;
  readonly moveDepth: (delta: number) => void;
  readonly canGoBack: Accessor<boolean>;
};

function createAppRouter(parts: AppRouterParts): AppRouter {
  const { location, go, runTransition, tabPaths, confirmNavigation, cursor } =
    parts;
  return {
    push(href) {
      const path = normalizePath(hrefToPath(href));
      if (path === `${location.pathname}${location.search}${location.hash}`)
        return;
      confirmNavigation(() => {
        const kind = classifyPushTransition(
          location.pathname,
          path,
          tabPaths()
        );
        screenScrollMemory.forget(screenKeyOf(path));
        runTransition(kind, () => {
          go(path);
          parts.moveDepth(1);
        });
      });
    },
    replace(href, options) {
      const path = normalizePath(hrefToPath(href));
      confirmNavigation(() => {
        const kind = classifyReplaceTransition(
          location.pathname,
          path,
          options
        );
        screenScrollMemory.forget(screenKeyOf(path));
        runTransition(kind, () => {
          go(path, { replace: true });
        });
      });
    },
    back() {
      if (cursor.depth === 0) return;
      confirmNavigation(() => {
        const kind = tabPaths().has(normalizePath(location.pathname))
          ? 'tab'
          : 'backward';
        runTransition(kind, () => {
          parts.moveDepth(-1);
          cursor.poppingFromApp = true;
          go(-1);
        });
      });
    },
    canGoBack: parts.canGoBack,
  };
}

function registerDeviceBack(
  cursor: HistoryCursor,
  moveDepth: (delta: number) => void,
  options: { readonly documentHistory?: boolean | undefined }
): DeviceBackRegister {
  return (handler, fallback) => {
    if (cursor.depth === 0 && options.documentHistory) {
      prepareDeviceBack(fallback);
      moveDepth(1);
    }
    cursor.deviceBack = handler;
    return () => {
      if (cursor.deviceBack === handler) cursor.deviceBack = undefined;
    };
  };
}

function createTransitionRunner(
  props: AppRouterProviderProps
): (kind: NavigationTransitionKind, change: () => void) => void {
  return (kind, change) => {
    const enabled = props.transitions ?? props.documentHistory ?? true;
    if (!enabled) {
      change();
      return;
    }
    runViewTransition(kind, change, { onMetric: props.onTransitionMetric });
  };
}

function RoutedAppRouter(props: AppRouterProviderProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = usePendingNavigation();
  const confirmNavigation = useConfirmNavigation();
  const cursor: HistoryCursor = {
    confirmed: false,
    poppingFromApp: false,
    deviceBack: undefined,
    depth: 0,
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
    setCanGoBack(cursor.depth > 0);
  };
  const tabPaths = createMemo(
    () => new Set((props.tabPaths ?? []).map((entry) => normalizePath(entry)))
  );
  const router = createAppRouter({
    location,
    go,
    runTransition: createTransitionRunner(props),
    tabPaths,
    confirmNavigation,
    cursor,
    moveDepth,
    canGoBack,
  });
  const navigationState = createAddressNavigationState(location, go);
  const register = registerDeviceBack(cursor, moveDepth, props);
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
      <RoutedAppRouter
        documentHistory={props.documentHistory}
        transitions={props.transitions}
        tabPaths={props.tabPaths}
        onTransitionMetric={props.onTransitionMetric}
      >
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
    replace: (href, options) =>
      confirmNavigation(() => router.replace(href, options)),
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
