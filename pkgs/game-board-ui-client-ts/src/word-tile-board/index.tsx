import { t } from '@lingui/core/macro';
import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import { cellGridStep } from '../cell-grid-board/index';
import styles from './word-tile-board.module.css';
import { BoardRows } from './word-tile-cell';
import { startTileMove } from './word-tile-drag';
import { bindWordPointers } from './word-tile-navigation';
import { WordTileSquareDetails } from './word-tile-square-details';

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
  readonly onMoveTile?: (source: string, destination: string | null) => void;
  readonly dropBoardId?: string | undefined;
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
  /** A board nobody here can play on opens fitted on phones, so it never becomes a scroll area with nothing to focus. */
  readonly readOnly?: boolean | undefined;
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
): void {
  const center = (): void => {
    const index = focusIndex();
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
}

function createFocusState(props: WordTileBoardProps) {
  const [selectedIndex, setFocusIndex] = createSignal<number>();
  const focusIndex = () => selectedIndex() ?? centreIndex(props);
  return { focusIndex, setFocusIndex };
}

function createBoardView(props: WordTileBoardProps) {
  const { focusIndex, setFocusIndex } = createFocusState(props);
  const compact = createMediaQuery('(max-width: 639px)');
  const enlarged = () => compact() && !props.readOnly;
  const cells = createStableCells(() => props.cells);
  let element: HTMLDivElement | undefined;
  const root = (): HTMLDivElement | undefined => element;
  const setRoot = (value: HTMLDivElement): void => {
    element = value;
  };
  const [viewport, setViewport] = createSignal<HTMLDivElement>();
  const cue = useUiCue();
  createEffect(
    () =>
      !props.readOnly && props.dropBoardId && props.onMoveTile
        ? viewport()
        : undefined,
    (clip) => {
      const board = root();
      if (!clip || !board) return undefined;
      return bindWordPointers(clip, (event) =>
        startTileMove(board, event, { board: props, cue })
      );
    }
  );
  createPrecisionCenter(viewport, root, enlarged, focusIndex);
  const view = {
    enlarged,
    cells,
    label: () => cells()[focusIndex()]?.label ?? '',
    detail: () => cells()[focusIndex()]?.detail,
  };
  const onKey = boardKeyboard(props, (next) => {
    setFocusIndex(next);
    focusCell(element, next);
  });
  return {
    view,
    focusIndex,
    setFocusIndex,
    setRoot,
    setViewport,
    onKey,
  };
}

type BoardState = ReturnType<typeof createBoardView>;

function BoardViewport(props: {
  board: WordTileBoardProps;
  state: BoardState;

  measure: 'full' | 'compact';
}): JSX.Element {
  const view = () => props.state.view;
  return (
    <div
      ref={props.state.setViewport}
      class={styles['viewport']}
      data-enlarged={String(view().enlarged())}
      data-measure={props.measure}
      role="region"
      aria-label={t`Scrollable word board`}
    >
      <div
        data-drop-board={
          props.board.readOnly ? undefined : props.board.dropBoardId
        }
        ref={props.state.setRoot}
        class={`${styles['board']} ${paint['wordSurface']}`}
        data-game-surface="word-tiles"
        data-measure={props.measure}
        data-enlarged={String(view().enlarged())}
        role="group"
        aria-label={props.board.label}
        aria-describedby={
          !props.board.readOnly &&
          props.board.dropBoardId &&
          props.board.onMoveTile
            ? [props.board.describedBy, props.board.testId + '-gestures']
                .filter(Boolean)
                .join(' ')
            : props.board.describedBy
        }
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
          onKey={props.state.onKey}
        />
      </div>
    </div>
  );
}

/** The full grid fits on desktop. Phones scroll native-size cells with sticky coordinates. */
export function WordTileBoard(props: WordTileBoardProps): JSX.Element {
  const state = createBoardView(props);
  return (
    <StackVertical gap="none">
      <Show when={!props.readOnly && props.dropBoardId && props.onMoveTile}>
        <VisuallyHidden>
          <span
            id={props.testId + '-gestures'}
          >{t`Drag a tentative tile to move it or tap its rack slot to return it.`}</span>
        </VisuallyHidden>
      </Show>
      <div class={styles['precision']}>
        <BoardViewport
          board={props}
          state={state}
          measure={props.measure ?? 'full'}
        />
        <WordTileSquareDetails
          testId={props.testId}
          label={state.view.label()}
          detail={state.view.detail()}
        />
      </div>
    </StackVertical>
  );
}
