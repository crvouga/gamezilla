import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { definePrimitive } from '@ui-sdk/core';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createParts } from '@ui-sdk/solid/primitive';
import { createMemo, createSignal, For, Show } from 'solid-js';
import styles from './cell-grid-board.module.css';
import battleship from './cell-grid-board-battleship.module.css';
import quoridor from './cell-grid-board-quoridor.module.css';

export type CellGridTone = 'open' | 'occupied' | 'quiet' | 'alert' | 'critical';
export type CellGridEmphasis =
  | 'none'
  | 'recent'
  | 'pending'
  | 'preview'
  | 'refused';
export type CellGridEdge = 'top' | 'right' | 'bottom' | 'left';
export type CellGridCell = {
  readonly id: string;
  readonly arrivingShot?: boolean | undefined;
  readonly goal?: boolean | undefined;
  readonly glyph: string;
  readonly label: string;
  readonly tone: CellGridTone;
  readonly emphasis?: CellGridEmphasis | undefined;
  readonly outlined?: boolean | undefined;
  readonly enabled: boolean;
  readonly edges?: readonly CellGridEdge[] | undefined;
  readonly previewEdges?: readonly CellGridEdge[] | undefined;
  readonly identity?: 'one' | 'two' | 'three' | 'four' | undefined;
};
export type CellGridBoardProps = {
  readonly battleshipSurface?: 'fleet' | 'target';
  /**
   * Playing-surface palette; never themes the surrounding application.
   * `checkered` is a wooden board of alternating light and dark squares
   * (`boardLight` / `boardDark`) whose glyphs fill most of a square and
   * whose labels sit inside the edge squares' corners, as a chess board's
   * coordinates do: row labels at the top left of the first column, column
   * labels at the bottom right of the last row, so the board is square and
   * its insets equal on both sides.
   * `sokoban` is a Sokoban board being built, drawn as the puzzle is
   * played: `occupied` cells are its walls, dark solid blocks; `open` cells
   * light floor; `quiet` cells are outside it. A cell's `identity` draws
   * its piece as a token most of the square wide (`one` a crate, `two` a
   * crate on its goal, `three` the worker, `four` a goal), and its squares
   * are larger, so the board leads its screen.
   */
  readonly boardTheme?:
    | 'battleship'
    | 'quoridor'
    | 'checkered'
    | 'sokoban'
    | undefined;
  /**
   * The grid spans its column's whole width, its cells growing past 44px,
   * so a game's board lines up with the seats above and below it. Unset,
   * a cell stops at 44px and the grid at its own width.
   */
  readonly fill?: boolean | undefined;
  readonly label: string;
  readonly testId: string;
  readonly columnLabels: readonly string[];
  readonly rowLabels: readonly string[];
  /** Row-major, one per column and row. */
  readonly cells: readonly CellGridCell[];
  /** Defaults to `${testId}-cell-${id}`. */
  readonly cellTestId?: ((id: string) => string) | undefined;
  readonly onActivate?: ((id: string) => void) | undefined;
  /** The cell under the pointer or focus, `null` when it leaves. */
  readonly onPreview?: ((id: string | null) => void) | undefined;
  /** A key the grid does not use itself; `true` when it was handled. */
  readonly onCellKey?: ((key: string, id: string) => boolean) | undefined;
  readonly describedBy?: string | undefined;
};
type CellPreviews = Pick<CellGridBoardProps, 'cells' | 'onPreview'>;
const previewState = (options: CellPreviews) => ({
  available: !!options.onPreview,
});
const previews = definePrimitive({
  name: 'cell-grid-preview',
  options: { cells: 'value', onPreview: 'callback' },
  state: previewState,
  sync: previewState,
  api: (context) => ({
    cells: () =>
      context.options().cells.map(({ id, label }) => ({ value: id, label })),
    previewCell(choice: unknown) {
      const options = context.options();
      const cell = options.cells.find(
        ({ id, label }) => choice === id || choice === label
      );
      if (!options.onPreview || !cell)
        throw new Error('Choose a cell on the current board.');
      options.onPreview(cell.id);
    },
    clearPreview() {
      context.options().onPreview?.(null);
    },
  }),
  agent: {
    actions: ['previewCell', 'clearPreview'],
    shown: (state) => state.available,
    items: (api) => api.cells(),
    closed: true,
  },
  slots: (slot) => ({ root: slot({}) }),
});
const { Root: PreviewGrid } = createParts(previews, { root: 'div' });

export type CellGridSize = {
  readonly columns: number;
  readonly rows: number;
};

export function cellGridStep(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>,
  index: number,
  size: CellGridSize
): number | null {
  const column = index % size.columns;
  const row = Math.floor(index / size.columns);
  const at = (c: number, r: number): number =>
    Math.min(size.rows - 1, Math.max(0, r)) * size.columns +
    Math.min(size.columns - 1, Math.max(0, c));
  const corner = event.ctrlKey || event.metaKey;
  const steps: Readonly<Record<string, () => number>> = {
    ArrowLeft: () => at(column - 1, row),
    ArrowRight: () => at(column + 1, row),
    ArrowUp: () => at(column, row - 1),
    ArrowDown: () => at(column, row + 1),
    Home: () => (corner ? 0 : at(0, row)),
    End: () => (corner ? size.columns * size.rows - 1 : at(size.columns, row)),
  };
  return steps[event.key]?.() ?? null;
}

type CellCoordinates = {
  readonly row?: string | undefined;
  readonly column?: string | undefined;
};

type GridCellProps = {
  board: CellGridBoardProps;
  index: number;
  coordinates?: CellCoordinates | undefined;
  focusable: boolean;
  onFocusIndex: (index: number) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
};

const EDGE_SIDES: readonly CellGridEdge[] = ['top', 'right', 'bottom', 'left'];

function edgeAttrs(
  prefix: string,
  edges: readonly CellGridEdge[] | undefined
): Record<string, string> {
  return Object.fromEntries(
    EDGE_SIDES.map((side) => [
      `data-${prefix}-${side}`,
      String(edges?.includes(side) === true),
    ])
  );
}

function shadeOf(index: number, columnCount: number): 'light' | 'dark' {
  const columns = Math.max(1, columnCount);
  const row = Math.floor(index / columns);
  return (row + (index % columns)) % 2 === 0 ? 'light' : 'dark';
}

function CellCoordinate(props: {
  corner: 'row' | 'column';
  label: string | undefined;
}): JSX.Element {
  return (
    <Show when={props.label}>
      {(label) => (
        <span
          class={styles['coordinate']}
          data-corner={props.corner}
          aria-hidden="true"
        >
          {label()}
        </span>
      )}
    </Show>
  );
}

function GridCellButton(props: GridCellProps): JSX.Element {
  const cell = () => props.board.cells[props.index];
  const id = () => cell()?.id ?? '';
  return (
    <SdkButton
      type="button"
      class={`${styles['cell']} ${battleship['cell']}`}
      data-index={props.index}
      data-shade={shadeOf(props.index, props.board.columnLabels.length)}
      data-cell={id()}
      data-goal={cell()?.goal === true ? 'true' : undefined}
      data-testid={
        props.board.cellTestId?.(id()) ?? `${props.board.testId}-cell-${id()}`
      }
      data-shot-arrived={cell()?.arrivingShot}
      data-tone={cell()?.tone ?? 'open'}
      data-emphasis={cell()?.emphasis ?? 'none'}
      data-outlined={String(cell()?.outlined === true)}
      data-identity={cell()?.identity}
      {...edgeAttrs('edge', cell()?.edges)}
      {...edgeAttrs('preview-edge', cell()?.previewEdges)}
      aria-label={cell()?.label}
      aria-disabled={ariaBoolean(cell()?.enabled !== true)}
      tabindex={props.focusable ? 0 : -1}
      onFocus={() => {
        props.onFocusIndex(props.index);
        props.board.onPreview?.(id());
      }}
      onBlur={() => props.board.onPreview?.(null)}
      onPointerEnter={(event) => {
        if (
          event.pointerType === 'touch' &&
          props.board.battleshipSurface === 'fleet'
        )
          return;
        props.board.onPreview?.(id());
      }}
      onPointerLeave={() => props.board.onPreview?.(null)}
      onKeyDown={(event) => props.onKey(event, props.index)}
      onClick={() => {
        if (cell()?.enabled === true) props.board.onActivate?.(id());
      }}
    >
      <span class={styles['glyph']} aria-hidden="true">
        {cell()?.glyph ?? ''}
      </span>
    </SdkButton>
  );
}

function GridCell(props: GridCellProps): JSX.Element {
  return (
    <span class={styles['tile']}>
      <GridCellButton {...props} />
      <CellCoordinate corner="row" label={props.coordinates?.row} />
      <CellCoordinate corner="column" label={props.coordinates?.column} />
    </span>
  );
}

function cellCoordinates(
  board: CellGridBoardProps,
  row: number,
  column: number
): CellCoordinates {
  return {
    row: column === 0 ? board.rowLabels[row] : undefined,
    column:
      row === board.rowLabels.length - 1
        ? board.columnLabels[column]
        : undefined,
  };
}

function range(count: number): readonly number[] {
  return Array.from({ length: count }, (_, n) => n);
}

/**
 * A labelled square grid of cell buttons under column and row headers. One
 * cell is the tab stop; arrow keys move between cells, Home / End to a row's
 * ends (with Ctrl or Cmd, the grid's), Enter or Space activates. Cells stay
 * mounted as their content changes, so focus survives every update.
 */
export function CellGridBoard(props: CellGridBoardProps): JSX.Element {
  const [focusIndex, setFocusIndex] = createSignal(0);
  const rows = createMemo(() => range(props.rowLabels.length));
  const columns = createMemo(() => range(props.columnLabels.length));
  let root: HTMLDivElement | undefined;
  const onKey = (event: KeyboardEvent, index: number): void => {
    const size = {
      columns: props.columnLabels.length,
      rows: props.rowLabels.length,
    };
    const next = cellGridStep(event, index, size);
    if (next !== null) {
      event.preventDefault();
      setFocusIndex(next);
      root?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus();
      return;
    }
    const id = props.cells[index]?.id;
    if (id !== undefined && props.onCellKey?.(event.key, id) === true)
      event.preventDefault();
  };
  return (
    <PreviewGrid
      cells={props.cells}
      onPreview={props.onPreview}
      ref={(element) => {
        root = element;
      }}
      class={`${styles['board']} ${battleship['board']} ${quoridor['board']}`}
      data-board-theme={props.boardTheme ?? 'battleship'}
      data-battleship-surface={props.battleshipSurface}
      data-fill={String(props.fill === true)}
      role="group"
      aria-label={props.label}
      aria-describedby={props.describedBy}
      data-testid={props.testId}
      {...dataAttrs({ component: 'CellGridBoard' })}
      style={{ '--cell-grid-columns': props.columnLabels.length }}
    >
      <For each={rows()}>
        {(row) => (
          <>
            <For each={columns()}>
              {(column) => (
                <GridCell
                  board={props}
                  index={row * columns().length + column}
                  coordinates={cellCoordinates(props, row, column)}
                  focusable={focusIndex() === row * columns().length + column}
                  onFocusIndex={setFocusIndex}
                  onKey={onKey}
                />
              )}
            </For>
          </>
        )}
      </For>
    </PreviewGrid>
  );
}

export type CellGridLegendItem = {
  readonly glyph: string;
  readonly tone: CellGridTone;
  readonly outlined?: boolean | undefined;
  readonly label: string;
};

/**
 * `CellGridLegend` -- the key to a battleship-palette board's marks: each
 * mark drawn as a small cell exactly as the board draws it, beside what it
 * means, in one quiet row that wraps. The marks are pictures of the words,
 * so a listener hears only the words.
 *
 * @example
 * ```tsx
 * <CellGridLegend label="Key" items={[
 *   { glyph: '•', tone: 'quiet', label: 'Miss' },
 *   { glyph: '✕', tone: 'alert', label: 'Hit' },
 * ]} />
 * ```
 */
export function CellGridLegend(props: {
  readonly label: string;
  readonly items: readonly CellGridLegendItem[];
  readonly testId?: string | undefined;
}): JSX.Element {
  return (
    <ul
      class={styles['legend']}
      aria-label={props.label}
      data-testid={props.testId}
      {...dataAttrs({ component: 'CellGridLegend' })}
    >
      <For each={props.items}>
        {(item) => (
          <li class={styles['legendItem']}>
            <span
              class={`${styles['cell']} ${styles['legendMark']} ${battleship['cell']} ${battleship['legendMark']}`}
              data-tone={item.tone}
              data-outlined={String(item.outlined === true)}
              aria-hidden="true"
            >
              <span class={styles['glyph']}>{item.glyph}</span>
            </span>
            {item.label}
          </li>
        )}
      </For>
    </ul>
  );
}
