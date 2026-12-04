import { isAppTabActive } from '@libs/app-root-shared-ts/is-app-tab-active';
import { brandMarkSource } from '@libs/product-brand-shared-ts/brand-mark';
import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import { AppBar, type AppNavItem } from '@pkgs/ui-root-client-ts/app-bar';
import { AppLogo } from '@pkgs/ui-root-client-ts/app-logo';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import type { AppTabSpec } from './app-tabs';

const LOGO_SIZE = 32;

export type AppBarViewProps = {
  /** The composed subs' tabs, in their declared order. */
  readonly tabs: readonly AppTabSpec[];
  /** The current route; its tab is the current page. */
  readonly pathname: string;
  readonly onSelect: (tab: AppTabSpec) => void;
  /** The account menu and status; defaults to the frame's own. */
  readonly trailing?: JSX.Element;
  /** A minimized space's pill; defaults to the one a space published. */
  readonly live?: JSX.Element;
};

/**
 * The app bar, presentational: the product's mark and name, the tabs and
 * the account. `AppBarHost` supplies the tabs, route and account menu.
 * Compact layouts use the tab bar instead.
 */
export function AppBarView(props: AppBarViewProps): JSX.Element {
  let lastTabs: readonly AppTabSpec[] | undefined;
  const items = createMemo((): AppNavItem[] => {
    const currentTabs = props.tabs;
    const check: Assert = hotAssert();
    check.ok(
      lastTabs !== currentTabs,
      'AppBarView recomputed tab items without props.tabs changing'
    );
    lastTabs = currentTabs;
    return currentTabs.map((tab) => ({
      id: tab.name,
      label: tab.label,
      icon: tab.Icon,
      get active() {
        return isAppTabActive(tab.href, props.pathname, tab.alsoActiveUnder);
      },
      onClick: () => props.onSelect(tab),
      dataSet: { testid: tab.testID },
    }));
  });
  return (
    <AppBar
      leading={
        <AppLogo
          name={PRODUCT_NAME}
          markSrc={brandMarkSource()}
          size={LOGO_SIZE}
        />
      }
      items={items()}
      trailing={props.trailing}
      live={props.live}
    />
  );
}
