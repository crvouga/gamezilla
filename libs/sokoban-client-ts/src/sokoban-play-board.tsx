import type {
  SokobanBoard,
  SokobanPosition,
} from '@libs/sokoban-shared-ts/sokoban-types';
import {
  TileBoard,
  type TileBoardDirection,
  type TileBoardPiece,
} from '@pkgs/game-board-ui-client-ts/tile-board';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useWarehouseGestures } from '@pkgs/sokoban-board-client-ts/gestures';
import { warehouseArt } from '@pkgs/sokoban-board-client-ts/piece';
import {
  type Target,
  WarehouseChip,
  WarehouseTargets,
} from '@pkgs/sokoban-board-client-ts/view-tools';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import {
  type BoardWindow,
  cellOf,
  createSokobanTiles,
  followAxis,
  indexInWindow,
  sokobanPieces,
} from './sokoban-board-view';
import { useSokobanWords } from './use-sokoban-words';

type Props = {
  readonly board: SokobanBoard;
  readonly position: SokobanPosition;
  readonly focusOnEntry?: boolean | undefined;
  readonly startCloser?: boolean | undefined;
  readonly feedback?: JSX.Element;
  readonly tapEnabled?: boolean;
  readonly onDirection: (
    direction: TileBoardDirection,
    repeated?: boolean
  ) => void;
  readonly onTile: (index: number) => void;
};

type OutsideCount = { readonly crates: number; readonly goals: number };

function nextFrame(
  layout: SokobanBoard,
  position: SokobanPosition,
  closer: boolean,
  previous: BoardWindow | undefined
): BoardWindow {
  const columns = closer ? Math.min(6, layout.width) : layout.width;
  const rows = closer ? Math.min(6, layout.height) : layout.height;
  const same = previous?.columns === columns && previous.rows === rows;
  const left = followAxis(
    same ? previous.left : undefined,
    columns,
    layout.width,
    position.worker.x
  );
  const top = followAxis(
    same ? previous.top : undefined,
    rows,
    layout.height,
    position.worker.y
  );
  if (same && previous.left === left && previous.top === top) return previous;
  return { columns, rows, left, top };
}

function framedPiece(
  piece: TileBoardPiece,
  frame: BoardWindow,
  prior: TileBoardPiece | undefined
): TileBoardPiece {
  const column = piece.column - frame.left;
  const row = piece.row - frame.top;
  if (
    prior?.id === piece.id &&
    prior.tone === piece.tone &&
    prior.column === column &&
    prior.row === row
  )
    return prior;
  return { ...piece, art: warehouseArt[piece.tone], column, row };
}

function hiddenGoalCount(layout: SokobanBoard, shown: BoardWindow): number {
  if (shown.columns === layout.width && shown.rows === layout.height) return 0;
  return layout.squares.reduce(
    (count, square, index) =>
      square === 'goal' && indexInWindow(cellOf(layout, index), shown) < 0
        ? count + 1
        : count,
    0
  );
}

function outsideWindow(
  layout: SokobanBoard,
  position: SokobanPosition,
  shown: BoardWindow,
  hiddenGoals: number
): OutsideCount {
  let goals = hiddenGoals;
  let crates = 0;
  for (const crate of position.crates) {
    if (indexInWindow(crate, shown) >= 0) continue;
    crates++;
    if (layout.squares[crate.y * layout.width + crate.x] === 'goal') goals--;
  }
  return { crates, goals };
}

function createView(props: Props, closer: () => boolean) {
  const words = useSokobanWords();
  const board = createMemo(() => props.board);
  const frame = createMemo<BoardWindow>((previous) =>
    nextFrame(board(), props.position, closer(), previous)
  );
  const indexInBoard = (index: number) =>
    (Math.floor(index / frame().columns) + frame().top) * props.board.width +
    (index % frame().columns) +
    frame().left;
  const placePieces = createMemo(() =>
    createSokobanTiles(board(), words, frame())
  );
  const tiles = createMemo(() => placePieces()(props.position));
  const pieces = createMemo<readonly TileBoardPiece[]>((previous) => {
    const shown = frame();
    return sokobanPieces(board(), props.position).map((piece, index) =>
      framedPiece(piece, shown, previous?.[index])
    );
  });
  const hiddenGoals = createMemo(() => hiddenGoalCount(board(), frame()));
  const outside = createMemo(() =>
    outsideWindow(board(), props.position, frame(), hiddenGoals())
  );
  return { frame, tiles, pieces, indexInBoard, outside };
}

function OutsideChip(props: { readonly outside: OutsideCount }): JSX.Element {
  return (
    <WarehouseChip
      testId="sokoban-outside-view"
      crates={props.outside.crates}
      goals={props.outside.goals}
    >
      <Show
        when={props.outside.crates + props.outside.goals > 0}
        fallback={
          <VisuallyHidden>
            <Trans>Every crate and open goal is in view</Trans>
          </VisuallyHidden>
        }
      >
        <Trans>
          Out of view:{' '}
          <Plural value={props.outside.crates} one="# crate" other="# crates" />{' '}
          ·{' '}
          <Plural
            value={props.outside.goals}
            one="# open goal"
            other="# open goals"
          />
        </Trans>
      </Show>
    </WarehouseChip>
  );
}

function useTargets(
  view: ReturnType<typeof createView>,
  props: Props,
  closer: () => boolean,
  canClose: () => boolean
) {
  const { t } = useLingui();
  const worker = () => indexInWindow(props.position.worker, view.frame());
  const targets = createMemo(() => {
    const at = worker();
    const width = view.frame().columns;
    const tiles = view.tiles();
    const occupied = new Set(
      view.pieces().map((piece) => piece.row * width + piece.column)
    );
    const neighbors = [at - width, at + width, at - 1, at + 1];
    const moves = neighbors.flatMap<Target>((index) => {
      const tile = tiles[index];
      if (tile?.terrain !== 'open' || props.tapEnabled === false) return [];
      if (
        Math.abs((index % width) - (at % width)) +
          Math.abs(Math.floor(index / width) - Math.floor(at / width)) !==
        1
      )
        return [];
      return occupied.has(index)
        ? [{ index, label: t`Push ${tile.label}`, kind: 'push' as const }]
        : [{ index, label: t`Walk to ${tile.label}`, kind: 'walk' as const }];
    });
    if (!canClose()) return moves;
    return [
      ...moves,
      {
        index: at,
        label: closer() ? t`Show whole board` : t`Look closer`,
        kind: 'actor' as const,
      },
    ];
  });
  return { worker, targets };
}

/** A full-board overview with an optional readable view around the worker. */
export function SokobanPlayBoard(props: Props): JSX.Element {
  const { t } = useLingui();
  const { view, bind, tap, targets, closeView, canClose } =
    useBoardCamera(props);
  return (
    <>
      <TileBoard
        boardTheme="warehouse"
        bindPointerInput={bind}
        focusOnEntry={props.focusOnEntry}
        boardTool={
          <WarehouseTargets
            columns={view.frame().columns}
            rows={view.frame().rows}
            targets={targets()}
            tap={tap}
          />
        }
        feedback={props.feedback}
        inputDescription={
          canClose()
            ? t`Tap a square to walk or an adjacent crate to push. Swipe or use arrow keys to step. Tap the worker to switch between close and whole views.`
            : t`Tap a square to walk or an adjacent crate to push. Swipe or use arrow keys to step.`
        }
        label={
          closeView()
            ? t`Sokoban board, close view around the worker`
            : t`Sokoban board`
        }
        testId="sokoban-board"
        size="fill"
        columns={view.frame().columns}
        rows={view.frame().rows}
        tiles={view.tiles()}
        pieces={view.pieces()}
        onDirection={props.onDirection}
        onTile={tap}
      />
      <Show when={closeView()}>
        <OutsideChip outside={view.outside()} />
      </Show>
    </>
  );
}

function useBoardCamera(props: Props) {
  const cue = useUiCue();
  const [chosen, setChosen] = createSignal<boolean | undefined>(undefined);
  const closer = () => chosen() ?? props.startCloser === true;
  const large = () => props.board.width > 8 || props.board.height > 8;
  const [smallCells, setSmallCells] = createSignal(true);
  const canClose = () =>
    large() && (smallCells() || closer() || props.startCloser === true);
  const closeView = () => large() && closer();
  const view = createView(props, closeView);
  const { worker, targets } = useTargets(view, props, closeView, canClose);
  const tap = (index: number) => {
    if (index !== worker()) props.onTile(view.indexInBoard(index));
    else if (canClose()) {
      setChosen(!closeView());
      cue('tick');
    }
  };
  const gestures = useWarehouseGestures({
    puzzle: () => props.board,
    columns: () => view.frame().columns,
    rows: () => view.frame().rows,
    step: (direction) => props.onDirection(direction),
    tap,
  });
  const [element, setElement] = createSignal<HTMLElement>();
  function bind(board: HTMLElement) {
    gestures.bind(board);
    setElement(board);
  }
  createEffect(
    () => (large() && !closeView() ? element() : undefined),
    (board) => {
      if (!board || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry && entry.contentRect.width > 0)
          setSmallCells(entry.contentRect.width / props.board.width < 44);
      });
      observer.observe(board);
      return () => observer.disconnect();
    }
  );
  return { view, bind, tap, targets, closeView, canClose };
}
