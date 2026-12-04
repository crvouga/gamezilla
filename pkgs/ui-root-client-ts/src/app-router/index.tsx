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
  interruptActiveViewTransition,
  type NavigationTransitionDirection,
  runNavigationTransition,
} from '../view-transition';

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

function pathnameOf(path: string): string {
  const withoutHash = path.split('#')[0] ?? path;
  const withoutSearch = withoutHash.split('?')[0] ?? withoutHash;
  return normalizePath(withoutSearch);
}

function isTabToTab(
  fromPathname: string,
  toPath: string | undefined,
  tabPaths: ReadonlySet<string> | undefined
): boolean {
  if (tabPaths === undefined || toPath === undefined) return false;
  return (
    tabPaths.has(normalizePath(fromPathname)) &&
    tabPaths.has(pathnameOf(toPath))
  );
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

export type NavigationTransitionEvent = {
  readonly direction: NavigationTransitionDirection;
  readonly targetPath: string;
  readonly commitMs: number;
};

export type AppRouterProviderProps = {
  readonly documentHistory?: boolean | undefined;
  readonly tabPaths?: ReadonlySet<string> | undefined;
  readonly onNavigationTransition?:
    | ((event: NavigationTransitionEvent) => void)
    | undefined;
  readonly children: JSX.Element;
};

type DeviceBackRegister = (handler: () => void, fallback: string) => () => void;

type GoOptions = { replace: boolean; scroll?: boolean };

type HistoryCursor = {
  confirmed: boolean;
  poppingFromApp: boolean;
  transitioning: boolean;
  deviceBack: (() => void) | undefined;
  depth: number;
  entries: string[];
  index: number;
};

type TransitionConfig = {
  readonly tabPaths: () => ReadonlySet<string> | undefined;
  readonly onNavigationTransition: () =>
    | ((event: NavigationTransitionEvent) => void)
    | undefined;
};

function peekHistoryTarget(
  cursor: HistoryCursor,
  delta: number
): string | undefined {
  const nextIndex = cursor.index + delta;
  if (nextIndex < 0 || nextIndex >= cursor.entries.length) return undefined;
  return cursor.entries[nextIndex];
}

function resolvePopDirection(
  cursor: HistoryCursor,
  to: string | number
): {
  readonly direction: NavigationTransitionDirection;
  readonly targetPath: string | undefined;
  readonly nextIndex: number;
} | null {
  if (typeof to === 'number') {
    if (to === 0) return null;
    const nextIndex = Math.max(
      0,
      Math.min(cursor.entries.length - 1, cursor.index + to)
    );
    return {
      direction: to < 0 ? 'back' : 'forward',
      targetPath: peekHistoryTarget(cursor, to),
      nextIndex,
    };
  }
  const targetPathname = pathnameOf(to);
  if (
    cursor.index > 0 &&
    pathnameOf(cursor.entries[cursor.index - 1] ?? '') === targetPathname
  ) {
    return { direction: 'back', targetPath: to, nextIndex: cursor.index - 1 };
  }
  if (
    cursor.index + 1 < cursor.entries.length &&
    pathnameOf(cursor.entries[cursor.index + 1] ?? '') === targetPathname
  ) {
    return {
      direction: 'forward',
      targetPath: to,
      nextIndex: cursor.index + 1,
    };
  }
  return null;
}

function handlePopTransition(
  event: BeforeLeaveEventArgs,
  cursor: HistoryCursor,
  config: TransitionConfig
): void {
  const pop = resolvePopDirection(cursor, event.to);
  if (pop === null) return;
  if (isTabToTab(event.from.pathname, pop.targetPath, config.tabPaths())) {
    cursor.index = pop.nextIndex;
    interruptActiveViewTransition();
    return;
  }
  event.preventDefault();
  queueMicrotask(() => {
    runNavigationTransition(
      pop.direction,
      () => {
        cursor.index = pop.nextIndex;
        cursor.transitioning = true;
        try {
          event.retry(true);
        } finally {
          cursor.transitioning = false;
        }
      },
      {
        onCommit: ({ commitMs }) => {
          config.onNavigationTransition()?.({
            direction: pop.direction,
            targetPath: pop.targetPath ?? event.from.pathname,
            commitMs,
          });
        },
      }
    );
  });
}

function leaveGuard(
  event: BeforeLeaveEventArgs,
  cursor: HistoryCursor,
  navigation: ReturnType<typeof usePendingNavigation>,
  config: TransitionConfig
): void {
  if (cursor.transitioning) return;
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
  if (cursor.confirmed || event.defaultPrevented) return;
  if (navigation?.blocked()) {
    event.preventDefault();
    navigation.request(() => event.retry(true));
    return;
  }
  handlePopTransition(event, cursor, config);
}

type AppRouterParts = {
  readonly location: ReturnType<typeof useLocation>;
  readonly go: (to: string | number, options?: GoOptions) => void;
  readonly confirmNavigation: ReturnType<typeof useConfirmNavigation>;
  readonly cursor: HistoryCursor;
  readonly moveDepth: (delta: number) => void;
  readonly canGoBack: Accessor<boolean>;
  readonly config: TransitionConfig;
};

function commitTransition(args: {
  readonly direction: NavigationTransitionDirection;
  readonly fromPathname: string;
  readonly targetPath: string | undefined;
  readonly commit: () => void;
  readonly config: TransitionConfig;
}): void {
  if (isTabToTab(args.fromPathname, args.targetPath, args.config.tabPaths())) {
    interruptActiveViewTransition();
    args.commit();
    return;
  }
  runNavigationTransition(args.direction, args.commit, {
    onCommit: ({ commitMs }) => {
      args.config.onNavigationTransition()?.({
        direction: args.direction,
        targetPath: args.targetPath ?? args.fromPathname,
        commitMs,
      });
    },
  });
}

function createAppRouter(parts: AppRouterParts): AppRouter {
  const { location, go, confirmNavigation, cursor, moveDepth, config } = parts;
  return {
    push(href) {
      const path = normalizePath(hrefToPath(href));
      if (path === `${location.pathname}${location.search}${location.hash}`)
        return;
      confirmNavigation(() => {
        screenScrollMemory.forget(screenKeyOf(path));
        commitTransition({
          direction: 'forward',
          fromPathname: location.pathname,
          targetPath: path,
          commit: () => {
            cursor.entries = [
              ...cursor.entries.slice(0, cursor.index + 1),
              path,
            ];
            cursor.index = cursor.entries.length - 1;
            go(path);
            moveDepth(1);
          },
          config,
        });
      });
    },
    replace(href) {
      const path = normalizePath(hrefToPath(href));
      confirmNavigation(() => {
        screenScrollMemory.forget(screenKeyOf(path));
        interruptActiveViewTransition();
        cursor.entries[cursor.index] = path;
        go(path, { replace: true });
      });
    },
    back() {
      if (cursor.depth === 0) return;
      confirmNavigation(() => {
        const targetPath = peekHistoryTarget(cursor, -1);
        commitTransition({
          direction: 'back',
          fromPathname: location.pathname,
          targetPath,
          commit: () => {
            moveDepth(-1);
            if (cursor.index > 0) cursor.index -= 1;
            cursor.poppingFromApp = true;
            go(-1);
          },
          config,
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

function createHistoryCursor(initialPathname: string): HistoryCursor {
  return {
    confirmed: false,
    poppingFromApp: false,
    transitioning: false,
    deviceBack: undefined,
    depth: 0,
    entries: [normalizePath(initialPathname)],
    index: 0,
  };
}

function RoutedAppRouter(props: AppRouterProviderProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const navigation = usePendingNavigation();
  const confirmNavigation = useConfirmNavigation();
  const cursor = createHistoryCursor(untrack(() => location.pathname));
  const config: TransitionConfig = {
    tabPaths: () => props.tabPaths,
    onNavigationTransition: () => props.onNavigationTransition,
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
  useBeforeLeave((event) => leaveGuard(event, cursor, navigation, config));
  const [canGoBack, setCanGoBack] = createSignal(false);
  const moveDepth = (delta: number): void => {
    cursor.depth += delta;
    setCanGoBack(cursor.depth > 0);
  };
  const router = createAppRouter({
    location,
    go,
    confirmNavigation,
    cursor,
    moveDepth,
    canGoBack,
    config,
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
        tabPaths={props.tabPaths}
        onNavigationTransition={props.onNavigationTransition}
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
