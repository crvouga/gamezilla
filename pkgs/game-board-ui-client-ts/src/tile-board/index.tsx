import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  Show,
} from 'solid-js';
import { useTileBoardActions } from './actions';
import styles from './tile-board.module.css';

export type TileBoardTerrain = 'open' | 'solid' | 'none';
export type TileBoardTile = {
  readonly terrain: TileBoardTerrain;
  readonly marked: boolean;
  readonly markArt?: () => JSX.Element;
  readonly label: string;
};
export type TileBoardPiece = {
  readonly id: string;
  readonly column: number;
  readonly row: number;
  readonly glyph: string;
  readonly art?: (() => JSX.Element) | undefined;
  readonly tone: 'actor' | 'object' | 'settled';
};
export type TileBoardDirection = 'up' | 'down' | 'left' | 'right';
export type TileBoardProps = {
  readonly bindPointerInput?: (board: HTMLElement) => void;
  /**
   * Take focus when the board appears, so its keys work at once. Focus shows
   * its ring only when the person tabbed to it.
   */
  readonly focusOnEntry?: boolean | undefined;
  readonly feedback?: JSX.Element;
  readonly boardTool?: JSX.Element;
  readonly inputDescription?: string;
  readonly boardTheme?: 'warehouse';
  readonly label: string;
  readonly testId: string;
  readonly columns: number;
  readonly rows: number;
  /** Row-major, one per column and row. */
  readonly tiles: readonly TileBoardTile[];
  readonly pieces: readonly TileBoardPiece[];
  readonly disabled?: boolean | undefined;
  readonly describedBy?: string | undefined;
  /** Arrow keys or W A S D while the board has focus, or a swipe across it. */
  readonly onDirection?:
    | ((direction: TileBoardDirection, repeated?: boolean) => void)
    | undefined;
  /** A tap on the tile at this row-major index. */
  readonly onTile?: ((index: number) => void) | undefined;
  /**
   * `compact` (default): tiles of at most 44px. `fill`: the board is the
   * screen's hero and takes the whole box that holds it, width and height,
   * its tiles square and centred, its pieces scaled with the tiles.
   */
  readonly size?: 'compact' | 'fill' | undefined;
};

const KEYS: Readonly<Record<string, TileBoardDirection>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};
const SWIPE_PX = 24;

export function tileBoardSwipe(
  dx: number,
  dy: number
): TileBoardDirection | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

type PointerOrigin = { x: number; y: number; pointerId: number };
type TileBoardPointer = PointerEvent & { currentTarget: HTMLElement };

function tileAt(
  props: Pick<TileBoardProps, 'columns' | 'rows'>,
  event: PointerEvent,
  board: HTMLElement
): number | null {
  const box = board.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const column = Math.floor(
    ((event.clientX - box.left) / box.width) * props.columns
  );
  const row = Math.floor(((event.clientY - box.top) / box.height) * props.rows);
  return column < 0 || row < 0 || column >= props.columns || row >= props.rows
    ? null
    : row * props.columns + column;
}

function createTileBoardInput(props: TileBoardProps) {
  let origin: PointerOrigin | null = null;
  const interactive = () =>
    props.disabled !== true &&
    (props.onDirection !== undefined || props.onTile !== undefined);
  const release = (event: TileBoardPointer): void => {
    const from = origin;
    if (from === null || from.pointerId !== event.pointerId) return;
    origin = null;
    const board = event.currentTarget;
    if (board.hasPointerCapture(event.pointerId))
      board.releasePointerCapture(event.pointerId);
    if (!interactive()) return;
    const swipe = tileBoardSwipe(
      event.clientX - from.x,
      event.clientY - from.y
    );
    if (swipe !== null) return props.onDirection?.(swipe);
    const index = tileAt(props, event, board);
    if (index !== null) props.onTile?.(index);
  };
  const keyDown = (event: KeyboardEvent): void => {
    if (
      event.target !== event.currentTarget ||
      !interactive() ||
      props.onDirection === undefined
    )
      return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const direction = KEYS[key];
    if (direction === undefined) return;
    event.preventDefault();
    props.onDirection(direction, event.repeat);
  };
  const pointerDown = (event: TileBoardPointer): void => {
    if (
      props.bindPointerInput ||
      !interactive() ||
      origin !== null ||
      event.button !== 0
    )
      return;
    origin = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const cancel = (event: PointerEvent): void => {
    if (origin?.pointerId === event.pointerId) origin = null;
  };
  return { interactive, keyDown, pointerDown, release, cancel };
}

function TerrainLayer(props: {
  columns: number;
  rows: number;
  tiles: readonly TileBoardTile[];
  testId: string;
}): JSX.Element {
  const offsets = createMemo(() =>
    Array.from({ length: props.rows }, (_, row) => row * props.columns)
  );
  return (
    <div class={styles['tiles']} data-board-layer="terrain">
      <For each={offsets()}>
        {(start) => (
          <div class={styles['terrainRow']}>
            <For
              keyed={false}
              each={props.tiles.slice(start, start + props.columns)}
            >
              {(tile, index) => (
                <span
                  class={styles['tile']}
                  role="img"
                  aria-label={tile().label}
                  data-terrain={tile().terrain}
                  data-marked={String(tile().marked)}
                  data-testid={`${props.testId}-tile-${start + index}`}
                >
                  <Show when={tile().marked}>
                    <Show
                      when={tile().markArt}
                      keyed
                      fallback={
                        <span class={styles['mark']} aria-hidden="true" />
                      }
                    >
                      {(draw) => draw()}
                    </Show>
                  </Show>
                </span>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}

function PieceLayer(props: { pieces: readonly TileBoardPiece[] }): JSX.Element {
  return (
    <div class={styles['pieces']} data-board-layer="pieces" aria-hidden="true">
      <For keyed={false} each={props.pieces}>
        {(piece) => (
          <span
            class={styles['piece']}
            data-tone={piece().tone}
            data-piece={piece().id}
            style={{
              transform: `translate(${piece().column * 100}%, ${piece().row * 100}%)`,
            }}
          >
            <span class={styles['token']}>
              <Show when={piece().art} keyed fallback={piece().glyph}>
                {(draw) => draw()}
              </Show>
            </span>
          </span>
        )}
      </For>
    </div>
  );
}

function InputHelp(props: {
  id: string;
  text: string | undefined;
}): JSX.Element {
  return (
    <Show when={props.text}>
      {(help) => (
        <span id={props.id} class="sr-only">
          {help()}
        </span>
      )}
    </Show>
  );
}

function createTabFocus() {
  const [tabbed, setTabbed] = createSignal(false, { ownedWrite: true });
  return {
    get 'data-tabbed'() {
      return String(tabbed());
    },
    onBlur: () => setTabbed(false),
    onKeyUp: (event: KeyboardEvent) => {
      if (event.key === 'Tab') setTabbed(true);
    },
  };
}

/**
 * A rectangular board of tiles with pieces standing on them, steered as one
 * focus stop: arrow keys or W A S D give a direction, a swipe gives its
 * direction and a tap names a tile. Pieces glide between tiles unless the
 * person prefers reduced motion; logic never waits for the glide.
 */
export function TileBoard(props: TileBoardProps): JSX.Element {
  const instructionsId = createUniqueId();
  const input = createTileBoardInput(props);
  const actions = useTileBoardActions(props);
  const [board, setBoard] = createSignal<HTMLDivElement>();
  const focusProps = createTabFocus();
  createEffect(board, (element) => {
    if (props.focusOnEntry && input.interactive()) {
      element?.focus({ preventScroll: true });
    }
  });
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      {...actions}
      {...focusProps}
      ref={(element) => {
        setBoard(element);
        props.bindPointerInput?.(element);
      }}
      title={props.inputDescription}
      aria-details={props.inputDescription ? instructionsId : undefined}
      class={styles['board']}
      data-game-surface="sokoban"
      role="group"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabindex={input.interactive() ? 0 : -1}
      aria-label={props.label}
      aria-describedby={props.describedBy}
      aria-disabled={props.disabled === true ? 'true' : 'false'}
      data-testid={props.testId}
      data-disabled={String(props.disabled === true)}
      data-interactive={String(input.interactive())}
      data-board-theme={props.boardTheme}
      data-size={props.size ?? 'compact'}
      {...dataAttrs({ component: 'TileBoard' })}
      style={{
        '--tile-board-columns': props.columns,
        '--tile-board-rows': props.rows,
      }}
      onKeyDown={input.keyDown}
      onPointerDown={input.pointerDown}
      onPointerUp={input.release}
      onPointerCancel={input.cancel}
      onLostPointerCapture={input.cancel}
    >
      <InputHelp id={instructionsId} text={props.inputDescription} />
      <TerrainLayer {...props} />
      <PieceLayer pieces={props.pieces} />
      {props.boardTool}
      <Show when={props.feedback}>
        <div class={styles['feedback']}>{props.feedback}</div>
      </Show>
    </div>
  );
}
