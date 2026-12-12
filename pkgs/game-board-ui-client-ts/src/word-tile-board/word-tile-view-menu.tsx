import { t } from '@lingui/core/macro';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import type { JSX } from '@solidjs/web';
import { onSettled, Show } from 'solid-js';
import styles from './word-tile-overview.module.css';
import { WordTileSquareDetails } from './word-tile-square-details';

export function WordTileViewMenu(props: {
  testId: string;
  /** The chosen square's whole name. */
  position: string;
  /** Its short readout line, when the cell gives one. */
  detail?: string | undefined;
  open: boolean;
  trigger: () => HTMLElement | undefined;
  onClose: () => void;
  children: JSX.Element;
}): JSX.Element {
  const dismiss = (): void => {
    props.onClose();
    onSettled(() => {
      const active = document.activeElement;
      if (active === null || active === document.body || !active.isConnected)
        props.trigger()?.focus();
    });
  };
  return (
    <div class={styles['bar']} data-view-bar>
      <WordTileSquareDetails
        testId={props.testId}
        label={props.position}
        detail={props.detail}
      />
      <Show when={props.open}>
        <ResponsiveSurface
          visible={props.open}
          onClose={dismiss}
          title={t`Board map`}
          size="small"
        >
          {props.children}
        </ResponsiveSurface>
      </Show>
    </div>
  );
}
