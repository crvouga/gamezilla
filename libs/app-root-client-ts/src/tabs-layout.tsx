import type { SubRoute } from '@libs/sub-client-ts/client';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { usePathname, useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { KeepAlivePane } from '@pkgs/ui-root-client-ts/screen-focus';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { normalizePath } from '@pkgs/ui-root-shared-ts/href';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, For, Loading, Show } from 'solid-js';
import { useAppSubs } from './app-subs-context';
import { AppTabBar } from './app-tab-bar';
import {
  assertKeepAliveDeckInvariants,
  assertTabSwitchSyncBudget,
  createRenderStormGuard,
  monotonicPerfNow,
  scheduleTabSwitchFrameCheck,
} from './perf-assertions';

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
      const switched = previousPath !== null && previousPath !== path;
      previousPath = path;
      if (!switched) return undefined;
      assertTabSwitchSyncBudget(startedAt, path);
      return scheduleTabSwitchFrameCheck(startedAt, path, timers);
    }
  );
}

export function TabsLayout(props: RouteSectionProps): JSX.Element {
  const mode = useLayoutMode();
  const pathname = usePathname();
  const router = useRouter();
  const subs = useAppSubs();
  const tabRoutes = subs.routes.filter((entry) => entry.tab === true);
  const activeTab = createMemo(() => {
    const current = pathname();
    return tabRoutes.find((entry) => normalizePath(entry.path) === current);
  });
  const mountedTabs = createMemo<readonly SubRoute[]>((prev = []) => {
    const current = activeTab();
    if (current === undefined || prev.includes(current)) return prev;
    return [...prev, current];
  });
  useTabDeckPerfAssertions({
    pathname,
    mountedTabs,
    totalTabRoutes: tabRoutes.length,
  });
  const docks = (): JSX.Element => (
    <Loading fallback={null}>
      <For each={subs.tabsDocks}>{(Dock) => <Dock />}</For>
    </Loading>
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
        <Show when={activeTab() === undefined}>{props.children}</Show>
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
