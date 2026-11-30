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
  useAppFrameBreadcrumbs,
  useAppFrameGlobalTrailing,
  useAppFrameLiveSpace,
  useAppFrameScreenTitleId,
} from '../app-frame-chrome/index';
import type { IconComponent } from '../create-icon/index';
import { Maximize2Icon } from '../icons';
import { BreadcrumbPills } from '../screen-breadcrumb-trail/pills';
import styles from './bar-surface.module.css';

/** The accent a space wears on its bar: a faint wash. */
export type BarAccent = 'primary' | 'amber' | 'coral' | 'mint' | 'sky';

export type BarSurfaceProps = {
  /**
   * `bar`: a floating bar, one row at the bar height and radius (the app
   * bar, a space's bar, the phone's tab bar). `sheet`: a padded panel.
   */
  shape: 'bar' | 'sheet';
  /** The landmark the sheet is. */
  as?: 'header' | 'nav' | 'div' | undefined;
  /** Names a `nav` landmark. */
  label?: string | undefined;
  /** Tints the sheet with a space's accent. */
  accent?: BarAccent | undefined;
  children: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `BarSurface` -- the plastic the app's floating bars are made of: the
 * table's panel finish on a deeper floating shadow (`--elev-bar`), 58px
 * tall with an 18px radius. With an `accent` it is the lighter raised
 * plastic washed with that color: a space's bar. Text, icons and focus keep the app's roles. Features never paint a
 * bar themselves: they compose `AppBar`, `SpaceBar`, `BottomTabBar` or this.
 *
 * @example
 * ```tsx
 * <BarSurface shape="bar" as="header" accent="primary">…</BarSurface>
 * ```
 */
export function BarSurface(props: BarSurfaceProps): JSX.Element {
  const Host = dynamic(() => props.as ?? 'div');
  return (
    <Host
      class={styles['surface']}
      data-bar=""
      data-shape={props.shape}
      data-accent={props.accent}
      aria-label={props.label}
      {...dataAttrs({ component: 'BarSurface', ...props.dataSet })}
    >
      {props.children}
    </Host>
  );
}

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
      class={styles['appBarItem']}
      aria-label={props.item.label}
      aria-current={props.item.active ? 'page' : undefined}
      onClick={() => props.item.onClick()}
      {...dataAttrs({ component: 'AppBarItem', ...props.item.dataSet })}
    >
      <span class={styles['appBarArt']}>
        <Art
          size={ART_SIZE}
          color={props.item.active ? 'onPrimary' : 'textSecondary'}
        />
      </span>
      {/* Current or not, the label is the same face and weight, so
          selecting a destination never moves the row. */}
      <span
        class={styles['appBarItemLabel']}
        data-slot="label"
        data-label={props.item.label}
      >
        {props.item.label}
      </span>
    </SdkButton>
  );
}

/**
 * `AppBar` -- the app's own bar when no space is open: a floating plastic
 * sheet with the product's mark, the primary destinations centered (the
 * current one a raised tile of violet plastic, `aria-current="page"`), a
 * account. A minimized space’s `LiveSpacePill` sits on its own row below. On a subscreen (a
 * screen with ancestors) the destinations give way to its breadcrumbs. An open space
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
  const breadcrumbs = useAppFrameBreadcrumbs();
  const titleId = useAppFrameScreenTitleId();
  const live = (): JSX.Element => props.live ?? published();
  const trailing = (): JSX.Element => props.trailing ?? globalTrailing();
  return (
    <div class={styles['appBarFrame']}>
      <BarSurface
        shape="bar"
        as="header"
        dataSet={{ component: 'AppBar', ...props.dataSet }}
      >
        <div class={styles['appBarBrand']}>{props.leading}</div>
        <Show
          when={breadcrumbs().length > 1}
          fallback={
            <Show when={(props.items?.length ?? 0) > 0}>
              <nav class={styles['appBarNav']} aria-label={t`Navigation`}>
                <For each={props.items ?? []}>
                  {(item) => <NavItem item={item} />}
                </For>
              </nav>
            </Show>
          }
        >
          <div class={styles['appBarNav']}>
            <BreadcrumbPills breadcrumbs={breadcrumbs()} titleId={titleId()} />
          </div>
        </Show>
        <div class={styles['appBarEnd']}>
          <Show when={trailing()}>
            {(node) => <div class={styles['appBarAccount']}>{node()}</div>}
          </Show>
        </div>
      </BarSurface>
      <Show when={live()}>
        {(node) => <div class={styles['appBarLive']}>{node()}</div>}
      </Show>
    </div>
  );
}

export type LiveSpacePillProps = {
  /** What is running: the space, or its game (`Chess`). */
  title: string;
  /** Where it stands, after a dot: `your turn`, `2 people here`. */
  detail?: string | undefined;
  /**
   * `live` (mint light) while the space is in touch; `reconnecting` (amber)
   * while it is not. The words say it too.
   */
  status?: 'live' | 'reconnecting' | undefined;
  /** The whole accessible name: "Return to Chess, your turn". */
  label: string;
  /** Reopens the space. */
  onOpen: () => void;
  /**
   * `bar` (default): below the app bar. `dock`: compact chip above a
   * phone's tab bar.
   */
  placement?: 'bar' | 'dock' | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `LiveSpacePill` -- a minimized space, still running: a separate return control below
 * the app bar with a status light, what is running and where it
 * stands ("Chess · your turn"), and an expand glyph. Pressing it reopens
 * the space at once, without a transition. It replaces the bottom
 * mini-player.
 *
 * @example
 * ```tsx
 * <LiveSpacePill title="Chess" detail="your turn" label="Return to Chess, your turn" onOpen={open} />
 * ```
 */
export function LiveSpacePill(props: LiveSpacePillProps): JSX.Element {
  return (
    <button
      type="button"
      class={styles['livePill']}
      data-status={props.status ?? 'live'}
      data-placement={props.placement ?? 'bar'}
      data-testid={props.testId}
      aria-label={props.label}
      onClick={() => props.onOpen()}
      {...dataAttrs({ component: 'LiveSpacePill', ...props.dataSet })}
    >
      <span class={styles['pillLight']} aria-hidden="true" />
      <span class={styles['pillLabel']} aria-hidden="true">
        <span class={styles['pillTitle']}>{props.title}</span>
        <Show when={props.detail}>
          {(detail) => (
            <span class={styles['pillDetail']}>{`· ${detail()}`}</span>
          )}
        </Show>
      </span>
      <span class={styles['pillExpand']} aria-hidden="true">
        <Maximize2Icon size={20} color="currentColor" />
      </span>
    </button>
  );
}
