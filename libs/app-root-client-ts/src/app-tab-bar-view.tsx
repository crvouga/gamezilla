import { isAppTabActive } from '@libs/app-root-shared-ts/is-app-tab-active';
import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  BottomTabBar,
  type BottomTabBarItem,
} from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { AppTabSpec } from './app-tabs';

export type AppTabBarViewProps = {
  /** The composed subs' tabs, in their declared order. */
  readonly tabs: readonly AppTabSpec[];
  /** The current route; the tab it belongs to is the current page. */
  readonly pathname: string;
  readonly onSelect: (tab: AppTabSpec) => void;
  /** What floats above the bar (a minimized space's pill). */
  readonly dock?: JSX.Element;
};

/**
 * Compact bottom tab bar, presentational: the design-system `BottomTabBar` over the
 * given tabs. Each tab is a button handing its spec to `onSelect`; the one
 * matching `pathname` is the current page. `AppTabBar` supplies the tabs.
 */
export function AppTabBarView(props: AppTabBarViewProps): JSX.Element {
  const { t } = useLingui();
  let lastTabs: readonly AppTabSpec[] | undefined;
  const items = createMemo((): BottomTabBarItem[] => {
    const currentTabs = props.tabs;
    const check: Assert = hotAssert();
    check.ok(
      lastTabs !== currentTabs,
      'AppTabBarView recomputed tab items without props.tabs changing'
    );
    lastTabs = currentTabs;
    return currentTabs.map((tab) => ({
      id: tab.name,
      label: tab.label,
      icon: tab.Icon,
      get current() {
        return isAppTabActive(tab.href, props.pathname, tab.alsoActiveUnder);
      },
      onPress: () => props.onSelect(tab),
      dataSet: { component: 'AppTabButton', testid: tab.testID },
    }));
  });
  return (
    <BottomTabBar
      aria-label={t`Navigation`}
      items={items()}
      dock={props.dock}
      dataSet={{ component: 'AppTabBar' }}
    />
  );
}
