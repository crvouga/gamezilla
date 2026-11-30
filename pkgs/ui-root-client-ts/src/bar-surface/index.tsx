/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './bar-surface.module.css';

/** The accent a space wears on its bar: its tape and a faint wash. */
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
  /** A strip of tape at the upper left, in the accent: inside a space. */
  tape?: boolean | undefined;
  children: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `BarSurface` -- the plastic the app's floating bars are made of: the
 * table's panel finish on a deeper floating shadow (`--elev-bar`), 58px
 * tall with an 18px radius. With an `accent` it is the lighter raised
 * plastic washed with that color, and `tape` marks the corner: a space's
 * bar. Text, icons and focus keep the app's roles. Features never paint a
 * bar themselves: they compose `AppBar`, `SpaceBar`, `BottomTabBar` or this.
 *
 * @example
 * ```tsx
 * <BarSurface shape="bar" as="header" accent="primary" tape>…</BarSurface>
 * ```
 */
export function BarSurface(props: BarSurfaceProps): JSX.Element {
  const Host = dynamic(() => props.as ?? 'div');
  return (
    <Host
      class={styles['surface']}
      data-shape={props.shape}
      data-accent={props.accent ?? (props.tape ? 'primary' : undefined)}
      aria-label={props.label}
      {...dataAttrs({ component: 'BarSurface', ...props.dataSet })}
    >
      <Show when={props.tape}>
        <span class={styles['tape']} data-slot="tape" aria-hidden="true" />
      </Show>
      {props.children}
    </Host>
  );
}
