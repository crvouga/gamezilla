/** @jsxImportSource @solidjs/web */

import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  type ComponentDataSet,
  dataAttrs,
} from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For, Show } from 'solid-js';
import {
  useAppFrameGlobalTrailing,
  useAppFrameLiveSpace,
} from '../app-frame-chrome/index';
import type { IconComponent } from '../create-icon/index';
import { Paper } from '../paper/index';
import styles from './app-bar.module.css';

/** One primary destination in the app bar or the phone's tab bar. */
export type AppNavItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: IconComponent;
  readonly active: boolean;
  readonly onClick: () => void;
  /** DOM `data-*` identifiers for the destination. */
  readonly dataSet?: ComponentDataSet | undefined;
};

export type AppBarProps = {
  /** The product's mark and name (`AppLogo`). */
  leading?: JSX.Element | undefined;
  /** The primary destinations, in order. */
  items?: readonly AppNavItem[] | undefined;
  /**
   * The account menu and status. Defaults to the `AppFrameChromeProvider`
   * `globalTrailing` chrome.
   */
  trailing?: JSX.Element | undefined;
  /**
   * A minimized space's `LiveSpacePill`. Defaults to the pill a space
   * published (`usePublishLiveSpace`).
   */
  live?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const ART_SIZE = 24;

function NavItem(props: { item: AppNavItem }): JSX.Element {
  const Art = dynamic(() => props.item.icon);
  return (
    <SdkButton
      type="button"
      class={styles['item']}
      data-lip=""
      aria-label={props.item.label}
      aria-current={props.item.active ? 'page' : undefined}
      onClick={() => props.item.onClick()}
      {...dataAttrs({ component: 'AppBarItem', ...props.item.dataSet })}
    >
      <span class={styles['art']}>
        <Art
          size={ART_SIZE}
          color={props.item.active ? 'onPrimary' : 'textSecondary'}
        />
      </span>
      {/* Current or not, the label is the same face and weight, so
          selecting a destination never moves the row. */}
      <span
        class={styles['itemLabel']}
        data-slot="label"
        data-label={props.item.label}
      >
        {props.item.label}
      </span>
    </SdkButton>
  );
}

/**
 * `AppBar` -- the app's own bar when no space is open: a floating paper
 * sheet with the product's mark, the primary destinations (the current one
 * a raised tile of violet plastic, `aria-current="page"`), a minimized
 * space's `LiveSpacePill`, and the account in a well. An open space
 * replaces it with its `SpaceBar`; the two never stack. Wide layouts only:
 * a phone navigates from the `BottomTabBar`.
 *
 * Destinations are buttons in a `navigation` landmark (not ARIA tabs), in
 * the `banner` landmark; Tab moves through them in order.
 */
export function AppBar(props: AppBarProps): JSX.Element {
  const { t } = useLingui();
  const globalTrailing = useAppFrameGlobalTrailing();
  const published = useAppFrameLiveSpace();
  const live = (): JSX.Element => props.live ?? published();
  const trailing = (): JSX.Element => props.trailing ?? globalTrailing();
  return (
    <div class={styles['frame']}>
      <Paper
        shape="bar"
        as="header"
        dataSet={{ component: 'AppBar', ...props.dataSet }}
      >
        <div class={styles['brand']}>{props.leading}</div>
        <Show when={(props.items?.length ?? 0) > 0}>
          <nav class={styles['nav']} aria-label={t`Navigation`}>
            <For each={props.items ?? []}>
              {(item) => <NavItem item={item} />}
            </For>
          </nav>
        </Show>
        <div class={styles['live']}>{live()}</div>
        <Show when={trailing()}>
          {(node) => <div class={styles['account']}>{node()}</div>}
        </Show>
      </Paper>
    </div>
  );
}
