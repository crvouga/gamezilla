import type {
  SokobanBoard,
  SokobanPosition,
} from '@libs/sokoban-shared-ts/sokoban-types';
import { PadPlayfield } from '@pkgs/game-board-ui-client-ts/direction-pad';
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
  WarehouseControls,
  WarehousePad,
  WarehouseViewRow,
  WarehouseViewSwitch,
} from '@pkgs/sokoban-board-client-ts/view-tools';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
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
  readonly startCloser?: boolean | undefined;
  readonly feedback?: JSX.Element;
  /** The move pad under the board, when the player has one. */
  readonly pad?: (() => JSX.Element) | undefined;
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

function BoardControls(props: {
  readonly closer: boolean | undefined;
  readonly outside: OutsideCount;
  readonly pad: Props['pad'];
  readonly onSwitch: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <WarehouseControls>
      <Show when={props.closer !== undefined}>
        <WarehouseViewRow>
          <Show when={props.closer}>
            <OutsideChip outside={props.outside} />
          </Show>
          <WarehouseViewSwitch
            label={props.closer ? t`Show whole board` : t`Look closer`}
            closer={props.closer === true}
            onSwitch={props.onSwitch}
          />
        </WarehouseViewRow>
      </Show>
      <Show when={props.pad} keyed>
        {(pad) => <WarehousePad>{pad()}</WarehousePad>}
      </Show>
    </WarehouseControls>
  );
}

/** A full-board overview with an optional readable view around the worker. */
export function SokobanPlayBoard(props: Props): JSX.Element {
  const { t } = useLingui();
  const [chosen, setChosen] = createSignal<boolean | undefined>(undefined);
  const closer = () => chosen() ?? props.startCloser === true;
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
  const board = () => (
    <TileBoard
      boardTheme="warehouse"
      bindPointerInput={gestures.bind}
      focusOnEntry={props.focusOnEntry}
      boardTool={<WarehouseFit label={t`Fit board`} onFit={gestures.fit} />}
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
  return (
    <Show when={props.pad !== undefined || canClose()} fallback={board()}>
      <PadPlayfield
        testId="sokoban-playfield"
        board={board()}
        controls={
          <BoardControls
            closer={canClose() ? closeView() : undefined}
            outside={view.outside()}
            pad={props.pad}
            onSwitch={() => setChosen(!closer())}
          />
        }
      />
    </Show>
  );
}
