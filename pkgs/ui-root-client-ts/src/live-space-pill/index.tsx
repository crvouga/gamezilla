/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { Maximize2Icon } from '../icons';
import { runShellTransition } from '../shell-transition';
import styles from './live-space-pill.module.css';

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
  /** Reopens the space; the pill grows back into it. */
  onOpen: () => void;
  /**
   * `bar` (default): set into the app bar. `dock`: spans the column above a
   * phone's tab bar.
   */
  placement?: 'bar' | 'dock' | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `LiveSpacePill` -- a minimized space, still running: a dark well set into
 * the paper app bar with a status light, what is running and where it
 * stands ("Chess · your turn"), and an expand glyph. Pressing it reopens
 * the space, which grows back out of the pill (a fade under reduced
 * motion). It replaces the bottom mini-player.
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
      class={styles['pill']}
      data-status={props.status ?? 'live'}
      data-placement={props.placement ?? 'bar'}
      data-testid={props.testId}
      aria-label={props.label}
      onClick={() => runShellTransition(props.onOpen)}
      {...dataAttrs({ component: 'LiveSpacePill', ...props.dataSet })}
    >
      <span class={styles['light']} aria-hidden="true" />
      <span class={styles['label']} aria-hidden="true">
        <span class={styles['title']}>{props.title}</span>
        <Show when={props.detail}>
          {(detail) => <span class={styles['detail']}>{`· ${detail()}`}</span>}
        </Show>
      </span>
      <span class={styles['expand']} aria-hidden="true">
        <Maximize2Icon size={20} color="currentColor" />
      </span>
    </button>
  );
}
