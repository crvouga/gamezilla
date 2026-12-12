import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  type ComponentDataSet,
  dataAttrs,
} from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, For, Show } from 'solid-js';
import {
  useAppFrameBreadcrumbs,
  useAppFrameGlobalTrailing,
  useAppFrameLiveSpace,
  useAppFrameScreenTitleId,
  usePublishDockedPill,
} from '../app-frame-chrome/index';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import { Maximize2Icon } from '../icons';
import type { ScreenBaseBreadcrumb } from '../screen-base-types';
import { BreadcrumbPills } from '../screen-breadcrumb-trail/pills';
import { useUiCue } from '../theme-context/index';
import styles from './bar-surface.module.css';

export type BarProps = {
  /** The landmark the bar is. */
  as?: 'header' | 'nav' | 'div' | undefined;
  /** Names a `nav` landmark. */
  label?: string | undefined;
  children: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `Bar` -- one row across the top or the bottom of the app, at the bar
 * height. It is flat: its controls sit straight on the page, with no
 * surface, edge or shadow of its own. `AppBar`, `SpaceBar` and
 * `BottomTabBar` are made of it.
 *
 * @example
 * ```tsx
 * <Bar as="header">…</Bar>
 * ```
 */
export function Bar(props: BarProps): JSX.Element {
  const Host = dynamic(() => props.as ?? 'div');
  return (
    <Host
      class={styles['bar']}
      data-bar=""
      aria-label={props.label}
      {...dataAttrs({ component: 'Bar', ...props.dataSet })}
    >
      {props.children}
    </Host>
  );
}

export type AppNavItem = {
  readonly id: string;
  readonly label: string;
  readonly icon: IconComponent;
  readonly active: boolean;
  readonly onClick: () => void;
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
   * A minimized space's `LiveSpacePill`, set into the bar before the
   * account. Defaults to the pill a space published (`usePublishLiveSpace`).
   */
  live?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const ART_SIZE = 24;

function trailKey(breadcrumbs: readonly ScreenBaseBreadcrumb[]): string {
  return breadcrumbs
    .slice(0, -1)
    .map(({ name, href }, index) =>
      typeof name === 'string' ? name : (href ?? `#${index}`)
    )
    .join(' / ');
}

function NavItem(props: { item: AppNavItem }): JSX.Element {
  const cue = useUiCue();
  const Art = dynamic(() => props.item.icon);
  return (
    <SdkButton
      type="button"
      class={styles['appBarItem']}
      aria-label={props.item.label}
      aria-current={props.item.active ? 'page' : undefined}
      onClick={() => {
        if (!props.item.active) cue('tab');
        props.item.onClick();
      }}
      {...dataAttrs({ component: 'AppBarItem', ...props.item.dataSet })}
    >
      <span class={styles['appBarArt']}>
        <Art
          size={iconPixels(ART_SIZE)}
          color={props.item.active ? 'onPrimary' : 'textSecondary'}
        />
      </span>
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
 * `AppBar` -- the app's own bar when no space is open: one flat row with the product's mark, the primary destinations centered (the
 * current one a raised tile of violet plastic, `aria-current="page"`), and
 * the account. A minimized space’s `LiveSpacePill` sits inside the bar before
 * the account, so it never adds a row or moves the page. On a subscreen (a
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
  const trail = createMemo(() => trailKey(breadcrumbs()));
  const live = (): JSX.Element => props.live ?? published();
  const trailing = (): JSX.Element => props.trailing ?? globalTrailing();
  return (
    <div class={styles['appBarFrame']}>
      <Bar as="header" dataSet={{ component: 'AppBar', ...props.dataSet }}>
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
          <Show when={trail()} keyed>
            <div class={styles['appBarNav']}>
              <BreadcrumbPills
                breadcrumbs={breadcrumbs()}
                titleId={titleId()}
              />
            </div>
          </Show>
        </Show>
        <div class={styles['appBarEnd']}>
          <Show when={live()}>
            {(node) => <div class={styles['appBarLive']}>{node()}</div>}
          </Show>
          <Show when={trailing()}>
            {(node) => <div class={styles['appBarAccount']}>{node()}</div>}
          </Show>
        </div>
      </Bar>
    </div>
  );
}

export type LiveSpacePillProps = {
  'aria-haspopup'?: 'dialog';
  'aria-expanded'?: boolean;
  'aria-controls'?: string | undefined;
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
   * `bar` (default): inside the app bar, before the account. `dock`: a chip
   * on its own row above a phone's tab bar.
   */
  placement?: 'bar' | 'dock' | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `LiveSpacePill` -- a minimized space, still running: a return control with
 * a status light, what is running and where it stands ("Chess · your turn").
 * In the app bar (`bar`) it sits inside the bar's own height; docked on a
 * phone (`dock`) it takes its own row above the tab bar, with an expand
 * glyph, so it never covers the screen's last controls. Pressing it reopens
 * the space at once, without a transition.
 *
 * @example
 * ```tsx
 * <LiveSpacePill title="Chess" detail="your turn" label="Return to Chess, your turn" onOpen={open} />
 * ```
 */
export function LiveSpacePill(props: LiveSpacePillProps): JSX.Element {
  return (
    <>
      <Show when={props.placement === 'dock'}>
        <DockedPillPresence />
      </Show>
      <LiveSpacePillButton {...props} />
    </>
  );
}

function DockedPillPresence(): JSX.Element {
  usePublishDockedPill();
  return null;
}

function LiveSpacePillButton(props: LiveSpacePillProps): JSX.Element {
  const cue = useUiCue();
  return (
    <button
      type="button"
      aria-haspopup={props['aria-haspopup']}
      aria-expanded={
        props['aria-expanded'] === undefined
          ? undefined
          : props['aria-expanded']
            ? 'true'
            : 'false'
      }
      aria-controls={props['aria-controls']}
      class={styles['livePill']}
      data-status={props.status ?? 'live'}
      data-placement={props.placement ?? 'bar'}
      data-testid={props.testId}
      aria-label={props.label}
      title={props.label}
      onClick={() => {
        cue('forward');
        props.onOpen();
      }}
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
        <Maximize2Icon size={iconPixels(20)} tone="inherit" />
      </span>
    </button>
  );
}
