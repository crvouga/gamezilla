import type { SubRoute } from '@libs/sub-client-ts/client';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { usePathname, useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { KeepAlivePane } from '@pkgs/ui-root-client-ts/screen-focus';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { normalizePath } from '@pkgs/ui-root-shared-ts/href';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  For,
  Loading,
  Show,
  useContext,
} from 'solid-js';
import { useAppSubs } from './app-subs-context';
import { AppTabBar } from './app-tab-bar';
import {
  assertKeepAliveDeckInvariants,
  assertTabSwitchSyncBudget,
  createRenderStormGuard,
  monotonicPerfNow,
  scheduleTabSwitchFrameCheck,
} from './perf-assertions';

const PREWARM_INITIAL_DELAY_MS = 120;
const PREWARM_STEP_DELAY_MS = 60;

const PersistentTabDeckContext = createContext<boolean>(false);

function useTabDeckPerfAssertions(args: {
  readonly pathname: () => string;
  readonly mountedTabs: () => readonly SubRoute[];
  readonly totalTabRoutes: number;
}): void {
  const timers = useTimers();
  const guardRenderStorm = createRenderStormGuard('TabsLayout');
  let previousMountedCount = 0;
  let previousPath: string | null = null;
  createEffect(
    () => ({ path: args.pathname(), mounted: args.mountedTabs() }),
    ({ path, mounted }) => {
      const startedAt = monotonicPerfNow();
      const activeCount = mounted.filter(
        (entry) => normalizePath(entry.path) === path
      ).length;
      assertKeepAliveDeckInvariants({
        mountedCount: mounted.length,
        previousMountedCount,
        totalTabRoutes: args.totalTabRoutes,
        activeCount,
        pathname: path,
      });
      previousMountedCount = mounted.length;
      guardRenderStorm();
      const switched =
        activeCount === 1 && previousPath !== null && previousPath !== path;
      previousPath = activeCount === 1 ? path : null;
      if (!switched) return undefined;
      assertTabSwitchSyncBudget(startedAt, path);
      return scheduleTabSwitchFrameCheck(startedAt, path, timers);
    }
  );
}

function useIdleTabPrewarm(args: {
  readonly ready: Accessor<boolean>;
  readonly tabRoutes: readonly SubRoute[];
  readonly mountedTabs: Accessor<readonly SubRoute[]>;
  readonly onPrewarm: (route: SubRoute) => void;
}): void {
  const timers = useTimers();
  createEffect(
    () => ({ ready: args.ready(), mounted: args.mountedTabs() }),
    ({ ready, mounted }) => {
      if (!ready) return undefined;
      const next = args.tabRoutes.find((route) => !mounted.includes(route));
      if (next === undefined) return undefined;
      const delay =
        mounted.length <= 1 ? PREWARM_INITIAL_DELAY_MS : PREWARM_STEP_DELAY_MS;
      const handle = timers.setTimeout(() => args.onPrewarm(next), delay);
      return () => timers.clearTimeout(handle);
    }
  );
}

function useMountedTabs(args: {
  readonly tabRoutes: readonly SubRoute[];
  readonly activeTab: Accessor<SubRoute | undefined>;
  readonly prewarmReady: Accessor<boolean>;
}): Accessor<readonly SubRoute[]> {
  const [prewarmed, setPrewarmed] = createSignal<readonly SubRoute[]>([]);
  const mountedTabs = createMemo<readonly SubRoute[]>((prev = []) => {
    let next = prev;
    const current = args.activeTab();
    if (current !== undefined && !next.includes(current)) {
      next = [...next, current];
    }
    for (const route of prewarmed()) {
      if (!next.includes(route)) next = [...next, route];
    }
    return next;
  });
  useIdleTabPrewarm({
    ready: args.prewarmReady,
    tabRoutes: args.tabRoutes,
    mountedTabs,
    onPrewarm: (route) =>
      setPrewarmed((prev) => (prev.includes(route) ? prev : [...prev, route])),
  });
  return mountedTabs;
}

function TabDeckSurface(props: {
  readonly prewarmReady: Accessor<boolean>;
  readonly fallbackChildren?: (() => JSX.Element) | undefined;
}): JSX.Element {
  const mode = useLayoutMode();
  const pathname = usePathname();
  const router = useRouter();
  const subs = useAppSubs();
  const tabRoutes = subs.routes.filter((entry) => entry.tab === true);
  const activeTab = createMemo(() => {
    const current = pathname();
    return tabRoutes.find((entry) => normalizePath(entry.path) === current);
  });
  const mountedTabs = useMountedTabs({
    tabRoutes,
    activeTab,
    prewarmReady: () => props.prewarmReady(),
  });
  useTabDeckPerfAssertions({
    pathname,
    mountedTabs,
    totalTabRoutes: tabRoutes.length,
  });
  const docks = (): JSX.Element => (
    <Show when={activeTab() !== undefined}>
      <Loading fallback={null}>
        <For each={subs.tabsDocks}>{(Dock) => <Dock />}</For>
      </Loading>
    </Show>
  );
  return (
    <StackVertical grow>
      <StackVertical grow>
        <For each={mountedTabs()}>
          {(route) => {
            const path = normalizePath(route.path);
            const active = createMemo(() => pathname() === path);
            return (
              <KeepAlivePane paneId={route.path} active={active}>
                <route.component />
              </KeepAlivePane>
            );
          }}
        </For>
        <Show when={activeTab() === undefined}>
          {props.fallbackChildren?.()}
        </Show>
      </StackVertical>
      <Show when={mode() === 'compact'} fallback={docks()}>
        <AppTabBar
          pathname={pathname()}
          dock={docks()}
          onSelect={(tab) => {
            if (pathname() !== tab.href) router.push(tab.href);
          }}
        />
      </Show>
    </StackVertical>
  );
}

/**
 * Keeps the top-level tab deck mounted across stack routes (e.g. `/space/:id`,
 * `/more`) so returning from any subscreen back to a tab is a <1ms visibility
 * toggle, and idle-prewarms remaining tabs after initial boot reveal.
 */
export function PersistentTabDeck(props: {
  readonly prewarmReady: Accessor<boolean>;
  readonly children: JSX.Element;
}): JSX.Element {
  const pathname = usePathname();
  const subs = useAppSubs();
  const tabPaths = new Set(
    subs.routes
      .filter((entry) => entry.tab === true)
      .map((entry) => normalizePath(entry.path))
  );
  const onTabRoute = createMemo(() => tabPaths.has(pathname()));
  return (
    <PersistentTabDeckContext value={true}>
      <KeepAlivePane paneId="__tabs__" active={onTabRoute}>
        <TabDeckSurface prewarmReady={() => props.prewarmReady()} />
      </KeepAlivePane>
      {props.children}
    </PersistentTabDeckContext>
  );
}

export function TabsLayout(props: RouteSectionProps): JSX.Element {
  const inPersistentDeck = useContext(PersistentTabDeckContext);
  return (
    <Show when={!inPersistentDeck}>
      <TabDeckSurface
        prewarmReady={() => false}
        fallbackChildren={() => props.children}
      />
    </Show>
  );
}
