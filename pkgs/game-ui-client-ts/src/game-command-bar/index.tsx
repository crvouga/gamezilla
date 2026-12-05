import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './game-command-bar.module.css';

export type GameCommandBarProps = {
  /** High-intent next action stacked above the command row. */
  readonly primary?: JSX.Element | undefined;
  /** Single horizontal row of secondary game actions with icons. */
  readonly children?: JSX.Element | undefined;
  /** Optional compact status or supplementary notes below the command row. */
  readonly footer?: JSX.Element | undefined;
  /** Render inside a bottom/side command bar or inside an end-game dialog. */
  readonly layout?: 'bar' | 'dialog' | undefined;
  readonly 'aria-label'?: string | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameCommandBar` -- consistent action bar shared across game sessions,
 * matchmaking, puzzle packs, and chess puzzles: an optional promoted primary
 * CTA above a single horizontal row of icon-equipped actions.
 */
export function GameCommandBar(props: GameCommandBarProps): JSX.Element {
  const primary = createScreenSlot(() => props.primary);
  const row = createScreenSlot(() => props.children);
  const footer = createScreenSlot(() => props.footer);
  return (
    <Show when={primary.present() || row.present() || footer.present()}>
      <div
        class={styles['commandBar']}
        data-layout={props.layout ?? 'bar'}
        role={props['aria-label'] !== undefined ? 'group' : undefined}
        aria-label={props['aria-label']}
        {...dataAttrs({ component: 'GameCommandBar', ...props.dataSet })}
      >
        <Show when={primary.present()}>
          <div class={styles['primary']} data-command-part="primary">
            {primary.content()}
          </div>
        </Show>
        <Show when={row.present()}>
          <div class={styles['row']} data-command-part="row">
            {row.content()}
          </div>
        </Show>
        <Show when={footer.present()}>
          <div class={styles['footer']} data-command-part="footer">
            {footer.content()}
          </div>
        </Show>
      </div>
    </Show>
  );
}
