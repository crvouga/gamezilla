/** @jsxImportSource @solidjs/web */
/**
 * Compact bottom tab bar over whichever tabs the composed subs contributed,
 * in their declared order. Each tab hands its spec to `onSelect`; the one
 * matching `pathname` is the current page.
 */

import type { JSX } from '@solidjs/web';
import { AppTabBarView } from './app-tab-bar-view';
import type { AppTabSpec } from './app-tabs';
import { useAppTabs } from './app-tabs';

export type AppTabBarProps = {
  readonly pathname: string;
  readonly onSelect: (tab: AppTabSpec) => void;
  /** What floats above the bar (a minimized space's pill). */
  readonly dock?: JSX.Element;
};

/** Wires `AppTabBarView` to the composed subs' tabs. */
export function AppTabBar(props: AppTabBarProps): JSX.Element {
  const tabs = useAppTabs();
  return (
    <AppTabBarView
      tabs={tabs()}
      pathname={props.pathname}
      onSelect={props.onSelect}
      dock={props.dock}
    />
  );
}
