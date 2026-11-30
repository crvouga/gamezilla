/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { dynamic, type JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './paper.module.css';

/** The accent a space wears on paper: its tape and a faint wash. */
export type PaperAccent = 'primary' | 'amber' | 'coral' | 'mint' | 'sky';

export type PaperProps = {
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
  accent?: PaperAccent | undefined;
  /** A strip of tape at the upper left, in the accent: inside a space. */
  tape?: boolean | undefined;
  children: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `Paper` -- the cream sheet the app's floating bars are cut from: a paper
 * gradient under a fine grain, a long cast shadow and a pressed lower edge
 * (`--elev-paper`). Inside it the text, icon, link and focus roles print in
 * ink (`--ink`, `--ink-muted`), so `P`, icons and `Button variant="paper"`
 * read on it without a color of their own. Features never paint paper
 * themselves: they compose `AppBar`, `SpaceBar`, `BottomTabBar` or this.
 *
 * @example
 * ```tsx
 * <Paper shape="bar" as="header" accent="primary" tape>…</Paper>
 * ```
 */
export function Paper(props: PaperProps): JSX.Element {
  const Host = dynamic(() => props.as ?? 'div');
  return (
    <Host
      class={styles['paper']}
      data-shape={props.shape}
      data-accent={props.accent ?? (props.tape ? 'primary' : undefined)}
      aria-label={props.label}
      {...dataAttrs({ component: 'Paper', ...props.dataSet })}
    >
      <Show when={props.tape}>
        <span class={styles['tape']} data-slot="tape" aria-hidden="true" />
      </Show>
      {props.children}
    </Host>
  );
}
