import '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import {
  emitCue,
  type UiCueChoice,
  type UiCuePort,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { GameSurfaceName } from '@pkgs/ui-root-shared-ts/css-vars';
import type { JSX } from '@solidjs/web';
import { definePrimitive } from '@ui-sdk/core';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createParts } from '@ui-sdk/solid/primitive';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  type BattleshipShipOverlayItem,
  BattleshipShipsLayer,
} from '../battleship-ships/index';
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
  readonly art?: () => JSX.Element;
  readonly glyph: string;
  readonly label: string;
  readonly tone: CellGridTone;
  readonly emphasis?: CellGridEmphasis | undefined;
  readonly outlined?: boolean | undefined;
  readonly enabled: boolean;
  readonly edges?: readonly CellGridEdge[] | undefined;
  readonly previewEdges?: readonly CellGridEdge[] | undefined;
  readonly wall?: 'h' | 'v' | undefined;
  readonly previewWall?: 'h' | 'v' | undefined;
  readonly identity?: 'one' | 'two' | 'three' | 'four' | undefined;
};
export type CellGridBoardProps = {
  readonly battleshipSurface?: 'fleet' | 'target';
  /** Continuous multi-cell warships rendered over the Battleship ocean layer. */
  readonly battleshipShips?: readonly BattleshipShipOverlayItem[] | undefined;
  /** Currently targeted or hovered cell id for live coordinate crosshair guides. */
  readonly activeCell?: string | null | undefined;
  /** Draw the row and column labels; `false` leaves them off the board. */
  readonly coordinates?: boolean | undefined;
  /** Highlight the row and column of the active cell; `false` turns it off. */
  readonly guides?: boolean | undefined;
  /** Zero-based top-left origin when displaying a cropped sub-grid of the 10x10 chart. */
  readonly gridOrigin?:
    | { readonly col: number; readonly row: number }
    | undefined;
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
  /**
   * The moment a press on an enabled cell names, `choose` unless set. Name
   * `none` where the press commits a move, which the game's own cue answers.
   */
  readonly cue?: UiCueChoice | undefined;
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

function pressCell(
  board: CellGridBoardProps,
  cell: CellGridCell | undefined,
  cue: UiCuePort
): void {
  if (cell?.enabled !== true || board.onActivate === undefined) return;
  emitCue(cue, board.cue ?? 'choose');
  board.onActivate(cell.id);
}

function cellShade(index: number, columnCount: number): 'light' | 'dark' {
  const columns = Math.max(1, columnCount);
  const row = Math.floor(index / columns);
  return (row + (index % columns)) % 2 === 0 ? 'light' : 'dark';
}

const EDGE_SIDES: readonly CellGridEdge[] = ['top', 'right', 'bottom', 'left'];

function edgeMarks(
  edges: readonly CellGridEdge[] | undefined,
  name: 'edge' | 'preview-edge'
): Record<string, string> {
  return Object.fromEntries(
    EDGE_SIDES.map((side) => [
      `data-${name}-${side}`,
      String(edges?.includes(side) === true),
    ])
  );
}

type ActiveAxis = {
  readonly column: string | undefined;
  readonly row: string | undefined;
};

function parseActiveAxis(cellId: string | null | undefined): ActiveAxis {
  if (!cellId) return { column: undefined, row: undefined };
  return {
    column: cellId.slice(0, 1).toUpperCase(),
    row: cellId.slice(1),
  };
}

function handleCellFocus(
  target: {
    board: CellGridBoardProps;
    index: number;
    onFocusIndex: (index: number) => void;
    onHoverCell: (id: string | null) => void;
  },
  id: string
): void {
  target.onFocusIndex(target.index);
  target.onHoverCell(id);
  target.board.onPreview?.(id);
}

function handleCellPointerEnter(
  event: PointerEvent,
  target: {
    board: CellGridBoardProps;
    onHoverCell: (id: string | null) => void;
  },
  id: string
): void {
  if (
    event.pointerType === 'touch' &&
    target.board.battleshipSurface === 'fleet'
  )
    return;
  target.onHoverCell(id);
  target.board.onPreview?.(id);
}

function clearCellHover(target: {
  board: CellGridBoardProps;
  onHoverCell: (id: string | null) => void;
}): void {
  target.onHoverCell(null);
  target.board.onPreview?.(null);
}

function CellButton(props: {
  board: CellGridBoardProps;
  index: number;
  crosshair: boolean;
  focusable: boolean;
  onFocusIndex: (index: number) => void;
  onHoverCell: (id: string | null) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
}): JSX.Element {
  const cue = useUiCue();
  const cell = createMemo(() => props.board.cells[props.index]);
  const id = () => cell()?.id ?? '';
  return (
    <SdkButton
      type="button"
      class={`${styles['cell']} ${battleship['cell']}`}
      data-index={props.index}
      data-shade={cellShade(props.index, props.board.columnLabels.length)}
      data-cell={id()}
      data-crosshair={props.crosshair ? 'true' : undefined}
      data-goal={cell()?.goal === true ? 'true' : undefined}
      data-testid={
        props.board.cellTestId?.(id()) ?? `${props.board.testId}-cell-${id()}`
      }
      data-shot-arrived={cell()?.arrivingShot}
      data-tone={cell()?.tone ?? 'open'}
      data-emphasis={cell()?.emphasis ?? 'none'}
      data-outlined={String(cell()?.outlined === true)}
      data-identity={cell()?.identity}
      data-wall={cell()?.wall}
      data-preview-wall={cell()?.previewWall}
      {...edgeMarks(cell()?.edges, 'edge')}
      {...edgeMarks(cell()?.previewEdges, 'preview-edge')}
      aria-label={cell()?.label}
      aria-disabled={ariaBoolean(cell()?.enabled !== true)}
      tabindex={props.focusable ? 0 : -1}
      onFocus={() => handleCellFocus(props, id())}
      onBlur={() => clearCellHover(props)}
      onPointerEnter={(event) => handleCellPointerEnter(event, props, id())}
      onPointerLeave={() => clearCellHover(props)}
      onKeyDown={(event) => props.onKey(event, props.index)}
      onClick={() => pressCell(props.board, cell(), cue)}
    >
      <span
        class={`${styles['glyph']} ${battleship['glyph']}`}
        aria-hidden="true"
      >
        <Show when={cell()?.art} keyed fallback={cell()?.glyph ?? ''}>
          {(draw) => draw()}
        </Show>
      </span>
    </SdkButton>
  );
}

function CellCoordinate(props: {
  corner: 'row' | 'column';
  label: string | undefined;
  active: boolean;
}): JSX.Element {
  return (
    <Show when={props.label}>
      {(label) => (
        <span
          class={`${styles['coordinate']} ${battleship['coordinate']}`}
          data-corner={props.corner}
          data-active={props.active ? 'true' : undefined}
          aria-hidden="true"
        >
          {label()}
        </span>
      )}
    </Show>
  );
}

function GridCell(props: {
  board: CellGridBoardProps;
  index: number;
  coordinates?: CellCoordinates | undefined;
  rowActive: boolean;
  columnActive: boolean;
  crosshair: boolean;
  focusable: boolean;
  onFocusIndex: (index: number) => void;
  onHoverCell: (id: string | null) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
}): JSX.Element {
  return (
    <span class={`${styles['tile']} ${battleship['tile']}`}>
      <CellButton
        board={props.board}
        index={props.index}
        crosshair={props.crosshair}
        focusable={props.focusable}
        onFocusIndex={props.onFocusIndex}
        onHoverCell={props.onHoverCell}
        onKey={props.onKey}
      />
      <CellCoordinate
        corner="row"
        label={props.coordinates?.row}
        active={props.rowActive}
      />
      <CellCoordinate
        corner="column"
        label={props.coordinates?.column}
        active={props.columnActive}
      />
    </span>
  );
}

function range(count: number): readonly number[] {
  return Array.from({ length: count }, (_, n) => n);
}

function cellCoordinates(
  props: CellGridBoardProps,
  row: number,
  column: number
): CellCoordinates {
  const topRail = (props.boardTheme ?? 'battleship') === 'battleship';
  if (props.coordinates === false) return {};
  return {
    row: column === 0 ? props.rowLabels[row] : undefined,
    column: (topRail ? row === 0 : row === props.rowLabels.length - 1)
      ? props.columnLabels[column]
      : undefined,
  };
}

function gridKey(
  board: CellGridBoardProps,
  setFocusIndex: (index: number) => void,
  root: () => HTMLElement | undefined
): (event: KeyboardEvent, index: number) => void {
  return (event, index) => {
    const size = {
      columns: board.columnLabels.length,
      rows: board.rowLabels.length,
    };
    const next = cellGridStep(event, index, size);
    if (next !== null) {
      event.preventDefault();
      setFocusIndex(next);
      root()
        ?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)
        ?.focus();
      return;
    }
    const id = board.cells[index]?.id;
    if (id !== undefined && board.onCellKey?.(event.key, id) === true)
      event.preventDefault();
  };
}

const GAME_SURFACE_BY_THEME: Partial<
  Record<NonNullable<CellGridBoardProps['boardTheme']>, GameSurfaceName>
> = {
  battleship: 'battleship',
  quoridor: 'quoridor',
  sokoban: 'sokoban',
};

function surfaceOf(
  theme: CellGridBoardProps['boardTheme']
): GameSurfaceName | undefined {
  const resolved = theme ?? 'battleship';
  return resolved === 'checkered' ? undefined : GAME_SURFACE_BY_THEME[resolved];
}

function BattleshipOceanBackdrop(props: {
  board: CellGridBoardProps;
  isBattleship: boolean;
}): JSX.Element {
  return (
    <Show
      when={props.isBattleship && props.board.battleshipSurface !== undefined}
    >
      <div class={battleship['oceanField']} aria-hidden="true">
        <Show when={props.board.battleshipShips}>
          {(ships) => (
            <BattleshipShipsLayer
              ships={ships()}
              columns={props.board.columnLabels.length}
              rows={props.board.rowLabels.length}
              origin={props.board.gridOrigin}
            />
          )}
        </Show>
      </div>
    </Show>
  );
}

function GridCellsMatrix(props: {
  board: CellGridBoardProps;
  rows: readonly number[];
  columns: readonly number[];
  isBattleship: boolean;
  activeAxis: ActiveAxis;
  focusIndex: number;
  onFocusIndex: (index: number) => void;
  onHoverCell: (id: string | null) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
}): JSX.Element {
  return (
    <For each={props.rows}>
      {(row) => (
        <For each={props.columns}>
          {(column) => {
            const index = () => row * props.columns.length + column;
            const colHit = () =>
              props.isBattleship &&
              props.activeAxis.column !== undefined &&
              props.activeAxis.column === props.board.columnLabels[column];
            const rowHit = () =>
              props.isBattleship &&
              props.activeAxis.row !== undefined &&
              props.activeAxis.row === props.board.rowLabels[row];
            return (
              <GridCell
                board={props.board}
                index={index()}
                coordinates={cellCoordinates(props.board, row, column)}
                rowActive={rowHit()}
                columnActive={colHit()}
                crosshair={
                  props.board.guides !== false &&
                  props.board.battleshipSurface === 'target' &&
                  (colHit() || rowHit())
                }
                focusable={props.focusIndex === index()}
                onFocusIndex={props.onFocusIndex}
                onHoverCell={props.onHoverCell}
                onKey={props.onKey}
              />
            );
          }}
        </For>
      )}
    </For>
  );
}

/** Renders a grid of game cells with coordinate labels and keyboard navigation. */
export function CellGridBoard(props: CellGridBoardProps): JSX.Element {
  const [focusIndex, setFocusIndex] = createSignal(0);
  const [hoveredCell, setHoveredCell] = createSignal<string | null>(null);
  const rows = createMemo(() => range(props.rowLabels.length));
  const columns = createMemo(() => range(props.columnLabels.length));
  const theme = () => props.boardTheme ?? 'battleship';
  const isBattleship = () => theme() === 'battleship';
  const hasShips = () => (props.battleshipShips?.length ?? 0) > 0;
  const activeAxis = createMemo(() =>
    parseActiveAxis(props.activeCell ?? hoveredCell())
  );
  let root: HTMLDivElement | undefined;
  const onKey = gridKey(props, setFocusIndex, () => root);
  return (
    <PreviewGrid
      cells={props.cells}
      onPreview={props.onPreview}
      ref={(element) => {
        root = element;
      }}
      class={`${styles['board']} ${battleship['board']} ${quoridor['board']}`}
      data-board-theme={theme()}
      data-game-surface={surfaceOf(props.boardTheme)}
      data-battleship-surface={props.battleshipSurface}
      data-has-ships={hasShips() ? 'true' : undefined}
      data-fill={String(props.fill === true)}
      role="group"
      aria-label={props.label}
      aria-describedby={props.describedBy}
      data-testid={props.testId}
      {...dataAttrs({ component: 'CellGridBoard' })}
      style={{ '--cell-grid-columns': props.columnLabels.length }}
    >
      <BattleshipOceanBackdrop board={props} isBattleship={isBattleship()} />
      <GridCellsMatrix
        board={props}
        rows={rows()}
        columns={columns()}
        isBattleship={isBattleship()}
        activeAxis={activeAxis()}
        focusIndex={focusIndex()}
        onFocusIndex={setFocusIndex}
        onHoverCell={setHoveredCell}
        onKey={onKey}
      />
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
              data-game-surface="battleship"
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
