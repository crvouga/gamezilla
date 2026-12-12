import { t } from '@lingui/core/macro';
import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  type Setter,
  Show,
  untrack,
} from 'solid-js';
import { cellGridStep } from '../cell-grid-board/index';
import styles from './word-tile-board.module.css';
import { BoardRows } from './word-tile-cell';
import { bindWordNavigation } from './word-tile-navigation';
import { WordTileOverview } from './word-tile-overview';
import { WordTileSquareDetails } from './word-tile-square-details';
import { WordTileViewMenu } from './word-tile-view-menu';

export type WordTileSquare = 'DL' | 'TL' | 'DW' | 'TW' | 'start';
export type WordTileCellState = 'empty' | 'committed' | 'tentative' | 'recent';

export type WordTileBoardCell = {
  readonly id: string;
  readonly letter: string;
  readonly points: number | null;
  readonly square: WordTileSquare | null;
  readonly state: WordTileCellState;
  readonly label: string;
  readonly detail?: string | undefined;
  readonly enabled: boolean;
};

function sameCell(a: WordTileBoardCell, b: WordTileBoardCell): boolean {
  return (
    a.id === b.id &&
    a.letter === b.letter &&
    a.points === b.points &&
    a.square === b.square &&
    a.state === b.state &&
    a.label === b.label &&
    a.detail === b.detail &&
    a.enabled === b.enabled
  );
}

export function reuseUnchangedCells(
  previous: readonly WordTileBoardCell[],
  next: readonly WordTileBoardCell[]
): readonly WordTileBoardCell[] {
  let changed = previous.length !== next.length;
  const kept = next.map((cell, index) => {
    const before = previous[index];
    if (before !== undefined && sameCell(before, cell)) return before;
    changed = true;
    return cell;
  });
  return changed ? kept : previous;
}

function centreIndex(
  board: Pick<WordTileBoardProps, 'rowLabels' | 'columnLabels'>
): number {
  return (
    Math.floor(board.rowLabels.length / 2) * board.columnLabels.length +
    Math.floor(board.columnLabels.length / 2)
  );
}

function createStableCells(
  read: () => readonly WordTileBoardCell[]
): () => readonly WordTileBoardCell[] {
  return createMemo<readonly WordTileBoardCell[]>((previous) =>
    reuseUnchangedCells(previous ?? [], read())
  );
}

export type WordTileBoardProps = {
  /** Locator mode shows the whole board; activation chooses a location, never a move. */
  readonly onMoveTile?: (source: string, destination: string | null) => void;
  readonly focusRequest?: number | undefined;
  readonly dropBoardId?: string | undefined;
  readonly purpose?: 'placement' | 'locator';
  /** Compact fitted board leaves room for rack and puzzle actions; enlarged cells stay full size. */
  readonly measure?: 'full' | 'compact';
  readonly label: string;
  readonly testId: string;
  readonly columnLabels: readonly string[];
  readonly rowLabels: readonly string[];
  /** Row-major, one per column and row. */
  readonly cells: readonly WordTileBoardCell[];
  /** Short printed names of the squares (`2L`, `3W`, `★`). */
  readonly squareText: (square: WordTileSquare) => string;
  readonly showPoints?: boolean | undefined;
  readonly onActivate?: ((id: string) => void) | undefined;
  /** Whether pressing a square changes anything; a press that does nothing makes no sound. */
  readonly canActivate?: ((id: string) => boolean) | undefined;
  readonly describedBy?: string | undefined;
};

function focusCell(root: HTMLDivElement | undefined, index: number): void {
  const cell = root?.querySelector<HTMLButtonElement>(
    `[data-index="${index}"]`
  );
  cell?.focus();
  cell?.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
    behavior: 'instant',
  });
}

function focusCellWhenSettled(
  root: () => HTMLDivElement | undefined,
  index: number
): void {
  onSettled(() => focusCell(root(), index));
}

function boardKeyboard(
  board: WordTileBoardProps,
  onFocus: (index: number) => void
): (event: KeyboardEvent, index: number) => void {
  return (event, index) => {
    const next = cellGridStep(event, index, {
      columns: board.columnLabels.length,
      rows: board.rowLabels.length,
    });
    if (next === null) return;
    event.preventDefault();
    onFocus(next);
  };
}

function createPrecisionCenter(
  viewport: () => HTMLDivElement | undefined,
  root: () => HTMLDivElement | undefined,
  enlarged: () => boolean,
  focusIndex: () => number
): (index?: number) => void {
  const center = (index: number = focusIndex()): void => {
    const element = viewport();
    if (!element || !enlarged()) return;
    const cell = root()?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!cell) return;
    const bounds = cell.getBoundingClientRect();
    const clip = element.getBoundingClientRect();
    element.scrollLeft +=
      bounds.left - clip.left - (element.clientWidth - bounds.width) / 2;
    element.scrollTop +=
      bounds.top - clip.top - (element.clientHeight - bounds.height) / 2;
  };
  createEffect(
    () => (enlarged() ? viewport() : undefined),
    (element) => {
      if (!element) return undefined;
      const fit = () => {
        element.parentElement?.style.setProperty(
          '--word-tile-gutter-x',
          `${element.offsetWidth - element.clientWidth}px`
        );
        element.style.setProperty(
          '--word-tile-gutter-y',
          `${element.offsetHeight - element.clientHeight}px`
        );
        center();
      };
      untrack(fit);
      return observeElementResize(element, fit);
    }
  );
  return center;
}

type BoardView = {
  readonly compact: () => boolean;
  readonly zoomed: () => boolean;
  readonly enlarged: () => boolean;
  readonly cells: () => readonly WordTileBoardCell[];
  readonly viewport: () => HTMLDivElement | undefined;
  readonly label: () => string;
  readonly detail: () => string | undefined;
  readonly resize: (enlarged: boolean) => void;
  readonly locate: (id: string) => void;
};

function BoardOverview(props: {
  board: WordTileBoardProps;
  view: BoardView;
  details?: boolean;
}): JSX.Element {
  return (
    <WordTileOverview
      board={props.board}
      cells={props.view.cells}
      viewport={props.view.viewport}
      details={
        props.details === true ? (
          <WordTileSquareDetails
            testId={props.board.testId}
            label={props.view.label()}
            detail={props.view.detail()}
          />
        ) : undefined
      }
      locator={(onChoose) => (
        <WordTileLocator
          {...props.board}
          purpose="locator"
          testId={`${props.board.testId}-map`}
          label={t`Whole board locator`}
          cells={props.view.cells().map((cell) => ({ ...cell, enabled: true }))}
          onActivate={onChoose}
        />
      )}
      onLocate={props.view.locate}
    />
  );
}

function BoardViewMenu(props: {
  board: WordTileBoardProps;
  view: BoardView;
  open: boolean;
  trigger: () => HTMLElement | undefined;
  onClose: () => void;
}): JSX.Element {
  return (
    <WordTileViewMenu
      testId={props.board.testId}
      position={props.view.label()}
      detail={props.view.detail()}
      open={props.open}
      trigger={props.trigger}
      onClose={props.onClose}
    >
      <StackVertical gap="md">
        <BoardOverview board={props.board} view={props.view} />
      </StackVertical>
    </WordTileViewMenu>
  );
}

function createFocusState(props: WordTileBoardProps) {
  const [selectedIndex, setFocusIndex] = createSignal<number>();
  const focusIndex = () => selectedIndex() ?? centreIndex(props);
  return { focusIndex, setFocusIndex };
}

function createSizeState(props: WordTileBoardProps) {
  const compact = createMediaQuery('(max-width: 639px)');
  const [choice, setEnlarged] = createSignal<boolean>();
  const enlarged = () => props.purpose !== 'locator' && (choice() ?? compact());
  return { compact, enlarged, setEnlarged };
}

function createBoardNavigation(
  props: WordTileBoardProps,
  viewport: () => HTMLDivElement | undefined,
  root: () => HTMLDivElement | undefined,
  options: { setCustomZoom: Setter<boolean>; toggle: () => void }
): { readonly reset: () => void } {
  const cue = useUiCue();
  let navigation: ReturnType<typeof bindWordNavigation> | undefined;
  createEffect(viewport, (clip) => {
    const element = root();
    if (!clip || !element || props.purpose === 'locator') return undefined;
    const bound = bindWordNavigation(clip, element, options.setCustomZoom, {
      board: props,
      cue,
      toggle: options.toggle,
    });
    navigation = bound;
    return () => bound.dispose();
  });
  return { reset: () => navigation?.reset() };
}

function createLocate(
  cells: () => readonly WordTileBoardCell[],
  viewing: () => boolean,
  setViewing: Setter<boolean>,
  show: (index: number) => void
): (id: string) => void {
  return (id) => {
    const index = cells().findIndex((cell) => cell.id === id);
    if (index < 0) return;
    if (!viewing()) {
      show(index);
      return;
    }
    setViewing(false);
    onSettled(() => show(index));
  };
}

function viewShortcuts(
  props: WordTileBoardProps,
  view: BoardView,
  onKey: ReturnType<typeof boardKeyboard>
) {
  return (event: KeyboardEvent, index: number) => {
    if (
      props.purpose === 'locator' ||
      event.ctrlKey ||
      event.metaKey ||
      !['+', '=', '-', '0'].includes(event.key)
    ) {
      onKey(event, index);
      return;
    }
    event.preventDefault();
    view.resize(event.key === '+' || event.key === '=');
  };
}

function bindFocusRequest(props: WordTileBoardProps, view: BoardView) {
  createEffect(
    () => props.focusRequest,
    () => {
      untrack(() => view.resize(!view.zoomed()));
    },
    { defer: true }
  );
}

function createBoardView(props: WordTileBoardProps) {
  const { focusIndex, setFocusIndex } = createFocusState(props);
  const { compact, enlarged, setEnlarged } = createSizeState(props);
  const [viewing, setViewing] = createSignal(false);
  const cells = createStableCells(() => props.cells);
  let element: HTMLDivElement | undefined;
  const root = (): HTMLDivElement | undefined => element;
  const setRoot = (value: HTMLDivElement): void => {
    element = value;
  };
  const [viewport, setViewport] = createSignal<HTMLDivElement>();
  const [customZoom, setCustomZoom] = createSignal(false);
  const navigation = createBoardNavigation(props, viewport, root, {
    setCustomZoom,
    toggle: () => view.resize(!view.zoomed()),
  });
  const center = createPrecisionCenter(viewport, root, enlarged, focusIndex);
  const show = (index: number): void => {
    setFocusIndex(index);
    focusCell(root(), index);
    center(index);
  };
  const view: BoardView = {
    compact,
    enlarged,
    zoomed: () => enlarged() || customZoom(),
    cells,
    viewport,
    label: () => cells()[focusIndex()]?.label ?? '',
    detail: () => cells()[focusIndex()]?.detail,
    resize: (value) => {
      navigation.reset();
      setViewing(false);
      setEnlarged(value);
      focusCellWhenSettled(root, focusIndex());
    },
    locate: createLocate(cells, viewing, setViewing, show),
  };
  bindFocusRequest(props, view);
  const onKey = boardKeyboard(props, (next) => {
    setFocusIndex(next);
    focusCell(element, next);
  });
  return {
    view,
    focusIndex,
    setFocusIndex,
    mapTrigger: () =>
      root()?.querySelector<HTMLElement>('[data-map-trigger]') ?? undefined,
    setRoot,
    setViewport,
    viewing,
    setViewing,
    onKey: viewShortcuts(props, view, onKey),
  };
}

type BoardState = ReturnType<typeof createBoardView>;

function BoardViewport(props: {
  board: WordTileBoardProps;
  state: BoardState;
  placement: boolean;
  measure: 'full' | 'compact';
}): JSX.Element {
  const view = (): BoardView => props.state.view;
  return (
    <div
      data-navigable={String(props.placement)}
      ref={props.state.setViewport}
      class={styles['viewport']}
      data-enlarged={String(view().enlarged())}
      data-measure={props.measure}
      role="region"
      aria-label={t`Scrollable word board`}
    >
      <div
        data-drop-board={props.placement ? props.board.dropBoardId : undefined}
        ref={props.state.setRoot}
        class={`${styles['board']} ${paint['wordSurface']}`}
        data-game-surface="word-tiles"
        data-measure={props.measure}
        data-enlarged={String(view().enlarged())}
        role="group"
        aria-label={props.board.label}
        aria-describedby={
          props.placement
            ? [props.board.describedBy, props.board.testId + '-gestures']
                .filter(Boolean)
                .join(' ')
            : props.board.describedBy
        }
        aria-keyshortcuts={props.placement ? 'Plus Minus 0' : undefined}
        data-testid={props.board.testId}
        {...dataAttrs({ component: 'WordTileBoard' })}
        style={{ '--word-tile-columns': props.board.columnLabels.length }}
      >
        <BoardRows
          board={props.board}
          enlarged={view().enlarged()}
          cells={view().cells}
          focusIndex={props.state.focusIndex}
          onFocusIndex={props.state.setFocusIndex}
          onMap={
            view().compact() ? () => props.state.setViewing(true) : undefined
          }
          onKey={props.state.onKey}
        />
      </div>
    </div>
  );
}

function WordTileLocator(props: WordTileBoardProps): JSX.Element {
  const state = createBoardView(props);
  return (
    <StackVertical gap="none">
      <P role="status">{state.view.label()}</P>
      <div class={styles['precision']} data-view-menu="false">
        <BoardViewport
          board={props}
          state={state}
          placement={false}
          measure={props.measure ?? 'full'}
        />
      </div>
    </StackVertical>
  );
}

/**
 * A word-game board: a labelled grid of square buttons under column and row
 * headers. Empty squares print their bonus; tiles show their letter and
 * value, a tentative tile dashed and a last-turn tile ringed (each also in
 * its label, so colour never carries a state alone). One cell is the tab
 * stop; arrow keys move, Home / End go to a row's ends, Enter or Space
 * activates. Phones start with precision cells. Pinch or wheel to zoom,
 * drag to pan and tap a coordinate to toggle between fitted and precise.
 */
export function WordTileBoard(props: WordTileBoardProps): JSX.Element {
  const state = createBoardView(props);
  const { view } = state;
  const placement = () => props.purpose !== 'locator';
  const measure = () => props.measure ?? 'full';
  return (
    <StackVertical gap="none">
      <Show when={placement()}>
        <VisuallyHidden>
          <span
            id={props.testId + '-gestures'}
          >{t`Pinch or scroll to zoom. Drag to pan. Tap a coordinate to switch views, or use plus and zero. Drag a tentative tile to move it or tap its rack slot to return it.`}</span>
        </VisuallyHidden>
      </Show>
      <Show when={!placement()}>
        <P role="status">{view.label()}</P>
      </Show>
      <div
        class={styles['precision']}
        data-view-menu={String(placement() && view.compact())}
      >
        <BoardViewport
          board={props}
          state={state}
          placement={placement()}
          measure={measure()}
        />
        <Show when={view.enlarged() && !view.compact()}>
          <BoardOverview board={props} view={view} details />
        </Show>
        <Show when={placement() && view.compact() && view.enlarged()}>
          <BoardViewMenu
            board={props}
            view={view}
            open={state.viewing()}
            trigger={state.mapTrigger}
            onClose={() => state.setViewing(false)}
          />
        </Show>
      </div>
      <Show when={placement() && !view.enlarged()}>
        <WordTileSquareDetails
          testId={props.testId}
          label={view.label()}
          detail={view.detail()}
        />
      </Show>
    </StackVertical>
  );
}
