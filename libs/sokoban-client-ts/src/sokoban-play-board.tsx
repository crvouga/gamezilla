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
import { WarehouseFit } from '@pkgs/sokoban-board-client-ts/fit';
import { useWarehouseGestures } from '@pkgs/sokoban-board-client-ts/gestures';
import { warehouseArt } from '@pkgs/sokoban-board-client-ts/piece';
import {
  WarehouseChip,
  WarehouseViewSwitch,
} from '@pkgs/sokoban-board-client-ts/view-tools';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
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
  readonly feedback?: JSX.Element;
  readonly onDirection: (direction: TileBoardDirection) => void;
  readonly onTile: (index: number) => void;
};

function createView(props: Props, closer: () => boolean) {
  const words = useSokobanWords();
  const board = createMemo(() => props.board);
  const frame = createMemo<BoardWindow>((previous) => {
    const layout = board();
    const columns = closer() ? Math.min(6, layout.width) : layout.width;
    const rows = closer() ? Math.min(6, layout.height) : layout.height;
    const same = previous?.columns === columns && previous.rows === rows;
    const left = followAxis(
      same ? previous.left : undefined,
      columns,
      layout.width,
      props.position.worker.x
    );
    const top = followAxis(
      same ? previous.top : undefined,
      rows,
      layout.height,
      props.position.worker.y
    );
    if (same && previous.left === left && previous.top === top) return previous;
    return { columns, rows, left, top };
  });
  const indexInBoard = (index: number) =>
    (Math.floor(index / frame().columns) + frame().top) * props.board.width +
    (index % frame().columns) +
    frame().left;
  const placePieces = createMemo(() =>
    createSokobanTiles(board(), words, frame())
  );
  const tiles = createMemo(() => placePieces()(props.position));
  const pieces = createMemo<readonly TileBoardPiece[]>((previous) =>
    sokobanPieces(board(), props.position).map((piece, index) => {
      const column = piece.column - frame().left;
      const row = piece.row - frame().top;
      const prior = previous?.[index];
      if (
        prior?.id === piece.id &&
        prior.tone === piece.tone &&
        prior.column === column &&
        prior.row === row
      )
        return prior;
      return { ...piece, art: warehouseArt[piece.tone], column, row };
    })
  );
  const hiddenGoals = createMemo(() => {
    const layout = board();
    const shown = frame();
    if (shown.columns === layout.width && shown.rows === layout.height)
      return 0;
    return layout.squares.reduce(
      (count, square, index) =>
        square === 'goal' && indexInWindow(cellOf(layout, index), shown) < 0
          ? count + 1
          : count,
      0
    );
  });
  const outside = createMemo(() => {
    const layout = board();
    const shown = frame();
    let goals = hiddenGoals();
    let crates = 0;
    for (const crate of props.position.crates) {
      if (indexInWindow(crate, shown) >= 0) continue;
      crates++;
      if (layout.squares[crate.y * layout.width + crate.x] === 'goal') goals--;
    }
    return { crates, goals };
  });
  return { frame, tiles, pieces, indexInBoard, outside };
}

/** A full-board overview with an optional readable view around the worker. */
export function SokobanPlayBoard(props: Props): JSX.Element {
  const { t } = useLingui();
  const [closer, setCloser] = createSignal(false);
  const canClose = () => props.board.width > 8 || props.board.height > 8;
  const closeView = () => canClose() && closer();
  const view = createView(props, closeView);
  const tap = (index: number) => props.onTile(view.indexInBoard(index));
  const gestures = useWarehouseGestures({
    puzzle: () => props.board,
    columns: () => view.frame().columns,
    rows: () => view.frame().rows,
    step: (direction) => props.onDirection(direction),
    tap,
  });
  return (
    <TileBoard
      boardTheme="warehouse"
      bindPointerInput={gestures.bind}
      focusOnEntry={props.focusOnEntry}
      boardTool={
        <>
          <WarehouseFit label={t`Fit board`} onFit={gestures.fit} />
          <Show when={canClose()}>
            <WarehouseViewSwitch
              label={closeView() ? t`Show whole board` : t`Look closer`}
              onSwitch={() => setCloser((value) => !value)}
            />
          </Show>
          <Show when={closeView()}>
            <WarehouseChip
              testId="sokoban-outside-view"
              crates={view.outside().crates}
              goals={view.outside().goals}
            >
              <Show
                when={view.outside().crates + view.outside().goals > 0}
                fallback={<Trans>Every crate and open goal is in view</Trans>}
              >
                <Trans>
                  Out of view:{' '}
                  <Plural
                    value={view.outside().crates}
                    one="# crate"
                    other="# crates"
                  />{' '}
                  ·{' '}
                  <Plural
                    value={view.outside().goals}
                    one="# open goal"
                    other="# open goals"
                  />
                </Trans>
              </Show>
            </WarehouseChip>
          </Show>
        </>
      }
      feedback={props.feedback}
      inputDescription={t`Swipe to step. Pinch or hold to zoom. Drag to pan when zoomed. Hold again to fit. Use + or - to zoom, Shift and arrow keys to pan, and 0 to fit.`}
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
  );
}
