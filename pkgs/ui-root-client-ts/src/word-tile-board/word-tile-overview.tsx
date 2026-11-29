import { t } from '@lingui/core/macro';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createEffect, createSignal, onSettled, Show } from 'solid-js';
import { observeElementResize } from '../observe-element-resize';
import { ResponsiveSurface } from '../responsive-surface/index';
import { P } from '../text/index';
import type { WordTileBoardCell, WordTileBoardProps } from './index';
import styles from './word-tile-overview.module.css';
import { WordTileRegions } from './word-tile-regions';

/** The visible squares, excluding the fixed coordinate strips. */
function viewingArea(viewport: HTMLDivElement) {
  const axisWidth =
    viewport.querySelector('[data-axis="row"]')?.getBoundingClientRect()
      .width ?? 0;
  const axisHeight =
    viewport.querySelector('[data-axis="column"]')?.getBoundingClientRect()
      .height ?? 0;
  const width = Math.max(1, viewport.scrollWidth - axisWidth);
  const height = Math.max(1, viewport.scrollHeight - axisHeight);
  return {
    x: viewport.scrollLeft / width,
    y: viewport.scrollTop / height,
    width: Math.max(0, viewport.clientWidth - axisWidth) / width,
    height: Math.max(0, viewport.clientHeight - axisHeight) / height,
  };
}

/**
 * Whole-board context for the enlarged board, beside it on a wide screen and
 * in the Board tools dialog on a phone; the outline tracks actual scrolling.
 */
export function WordTileOverview(props: {
  board: WordTileBoardProps;
  /** The board's cells, with unchanged squares kept as the same objects. */
  cells: () => readonly WordTileBoardCell[];
  /** The chosen square's details; a phone shows them beside its Board tools button. */
  details?: JSX.Element | undefined;
  viewport: () => HTMLDivElement | undefined;
  locator: (onChoose: (id: string) => void) => JSX.Element;
  onLocate: (id: string) => void;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const [box, setBox] = createSignal({ x: 0, y: 0, width: 1, height: 1 });
  createEffect(
    () => props.viewport(),
    (viewport) => {
      if (!viewport) return undefined;
      const read = () => setBox(viewingArea(viewport));
      read();
      viewport.addEventListener('scroll', read);
      const stop = observeElementResize(viewport, read);
      return () => {
        viewport.removeEventListener('scroll', read);
        stop();
      };
    }
  );
  return (
    <div class={styles['context']} data-overview>
      <WordTileRegions
        board={props.board}
        cells={props.cells()}
        box={box()}
        onLocate={props.onLocate}
      />
      <div class={styles['tools']}>
        <div class={styles['commands']}>
          <SdkButton
            type="button"
            class={styles['locator']}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >{t`Find a square`}</SdkButton>
        </div>
        <P variant="caption">{t`View an area`}</P>
        {props.details}
        <P variant="caption">{t`Outline shows viewing area.`}</P>
      </div>
      <Show when={open()}>
        <ResponsiveSurface
          visible={open()}
          onClose={() => setOpen(false)}
          title={t`Find a square on the board`}
          size="medium"
        >
          <P>{t`Choose a square to view on the enlarged board. This does not place a tile.`}</P>
          {props.locator((id) => {
            setOpen(false);
            // The square takes focus once the surface has closed and let go
            // of it.
            onSettled(() => {
              props.onLocate(id);
            });
          })}
        </ResponsiveSurface>
      </Show>
    </div>
  );
}
