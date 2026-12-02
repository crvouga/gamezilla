import { t } from '@lingui/core/macro';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For } from 'solid-js';
import type { WordTileBoardCell, WordTileBoardProps } from './index';
import styles from './word-tile-overview.module.css';

type RegionSpan = { start: string; end: string; id: string | undefined };

const REGION_INDEXES = Array.from({ length: 9 }, (_, index) => index);
const DIRECTIONS = ['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘'];

function regionOf(
  board: WordTileBoardProps,
  cells: readonly WordTileBoardCell[],
  index: number
): RegionSpan {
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

function RegionButton(props: {
  board: WordTileBoardProps;
  cells: readonly WordTileBoardCell[];
  index: number;
  onLocate: (id: string) => void;
}): JSX.Element {
  const span = () => regionOf(props.board, props.cells, props.index);
  return (
    <SdkButton
      type="button"
      class={styles['region']}
      aria-label={t`View ${span().start} to ${span().end}`}
      onClick={() => {
        const id = span().id;
        if (id) props.onLocate(id);
      }}
    >
      <span class={styles['direction']} aria-hidden="true">
        {DIRECTIONS[props.index]}
      </span>
    </SdkButton>
  );
}

function OverviewMap(props: {
  cells: readonly WordTileBoardCell[];
  box: { x: number; y: number; width: number; height: number };
  columns: number;
  rows: number;
}): JSX.Element {
  const columns = () => props.columns;
  const rows = () => props.rows;
  return (
    <svg
      class={styles['overview']}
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
            class={styles['square']}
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

/** Nine comfortable region targets preserve board context without placing a tile. */
export function WordTileRegions(props: {
  board: WordTileBoardProps;
  cells: readonly WordTileBoardCell[];
  box: { x: number; y: number; width: number; height: number };
  onLocate: (id: string) => void;
}): JSX.Element {
  const columns = () => props.board.columnLabels.length;
  const rows = () => props.board.rowLabels.length;
  return (
    <div>
      <div
        class={styles['regions']}
        data-testid={`${props.board.testId}-overview`}
      >
        <OverviewMap
          cells={props.cells}
          box={props.box}
          columns={columns()}
          rows={rows()}
        />
        <div
          class={styles['region-buttons']}
          role="group"
          aria-label={t`View a board region`}
        >
          <For each={REGION_INDEXES}>
            {(index) => (
              <RegionButton
                board={props.board}
                cells={props.cells}
                index={index}
                onLocate={props.onLocate}
              />
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
