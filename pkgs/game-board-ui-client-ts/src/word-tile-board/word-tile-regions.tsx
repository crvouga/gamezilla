import { t } from '@lingui/core/macro';
import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For } from 'solid-js';
import type { WordTileBoardCell, WordTileBoardProps } from './index';
import styles from './word-tile-overview.module.css';

function regionAt(
  board: WordTileBoardProps,
  cells: readonly WordTileBoardCell[],
  index: number
) {
  const columns = board.columnLabels.length;
  const rows = board.rowLabels.length;
  const x = Math.floor(((index % 3) * columns) / 3);
  const y = Math.floor((Math.floor(index / 3) * rows) / 3);
  const right = Math.ceil((((index % 3) + 1) * columns) / 3) - 1;
  const bottom = Math.ceil(((Math.floor(index / 3) + 1) * rows) / 3) - 1;
  const start = `${board.columnLabels[x]}${board.rowLabels[y]}`;
  const end = `${board.columnLabels[right]}${board.rowLabels[bottom]}`;
  const center =
    Math.floor((y + bottom) / 2) * columns + Math.floor((x + right) / 2);
  return { start, end, id: cells[center]?.id };
}

type RegionSpan = ReturnType<typeof regionAt>;

function OverviewMap(props: {
  board: WordTileBoardProps;
  cells: readonly WordTileBoardCell[];
  box: { x: number; y: number; width: number; height: number };
}): JSX.Element {
  const columns = () => props.board.columnLabels.length;
  const rows = () => props.board.rowLabels.length;
  return (
    <svg
      class={`${styles['overview']} ${paint['wordSurface']}`}
      style={{ '--word-map-columns': columns() }}
      viewBox={`0 0 ${columns()} ${rows()}`}
      role="img"
      aria-label={t`Whole board overview; outline shows the enlarged area`}
      {...dataAttrs({ component: 'WordTileOverview' })}
    >
      <For keyed={false} each={props.cells}>
        {(cell, index) => (
          <rect
            x={index % columns()}
            y={Math.floor(index / columns())}
            width="1"
            height="1"
            class={`${styles['square']} ${paint['wordSquare']}`}
            data-state={cell().state}
            data-square={cell().square ?? 'none'}
          />
        )}
      </For>
      <rect
        class={styles['window']}
        data-viewport-indicator="true"
        x={props.box.x * columns()}
        y={props.box.y * rows()}
        width={props.box.width * columns()}
        height={props.box.height * rows()}
      />
    </svg>
  );
}

function RegionButtons(props: {
  region: (index: number) => RegionSpan;
  onLocate: (id: string) => void;
}): JSX.Element {
  const cue = useUiCue();
  return (
    <div
      class={styles['region-buttons']}
      role="group"
      aria-label={t`View a board region`}
    >
      <For each={Array.from({ length: 9 }, (_, index) => index)}>
        {(index) => (
          <SdkButton
            type="button"
            class={styles['region']}
            aria-label={t`View ${props.region(index).start} to ${props.region(index).end}`}
            onClick={() => {
              const id = props.region(index).id;
              if (!id) return;
              cue('choose');
              props.onLocate(id);
            }}
          >
            <span class={styles['direction']} aria-hidden="true">
              {['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘'][index]}
            </span>
          </SdkButton>
        )}
      </For>
    </div>
  );
}

/** Nine comfortable region targets preserve board context without placing a tile. */
export function WordTileRegions(props: {
  board: WordTileBoardProps;
  cells: readonly WordTileBoardCell[];
  box: { x: number; y: number; width: number; height: number };
  onLocate: (id: string) => void;
}): JSX.Element {
  const region = (index: number) => regionAt(props.board, props.cells, index);
  return (
    <div>
      <div
        class={styles['regions']}
        data-game-surface="word-tiles"
        data-testid={`${props.board.testId}-overview`}
      >
        <OverviewMap board={props.board} cells={props.cells} box={props.box} />
        <RegionButtons region={region} onLocate={props.onLocate} />
      </div>
    </div>
  );
}
