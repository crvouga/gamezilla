import { t } from '@lingui/core/macro';
import { createBoardArrival } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import {
  type UiCuePort,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, createProjection, For, Show } from 'solid-js';
import type { WordTileBoardCell, WordTileBoardProps } from './index';
import styles from './word-tile-board.module.css';

type BoardCellProps = {
  board: WordTileBoardProps;
  cells: () => readonly WordTileBoardCell[];
  index: number;
  focusable: boolean;
  enlarged: boolean;
  onFocusIndex: (index: number) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
};

function activateCell(
  props: BoardCellProps,
  cell: WordTileBoardCell | undefined,
  cue: UiCuePort
): void {
  props.onFocusIndex(props.index);
  if (!cell?.enabled) return;
  const id = cell.id;
  if (
    props.board.purpose !== 'locator' &&
    props.board.canActivate?.(id) !== false
  )
    cue(cell.state === 'tentative' ? 'cancel' : 'pick');
  props.board.onActivate?.(id);
}

function CellContent(props: {
  board: WordTileBoardProps;
  cell: () => WordTileBoardCell | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.cell()?.letter}
      fallback={
        <span class={styles['square']} aria-hidden="true">
          <Show when={props.cell()?.square}>
            {(square) => <>{props.board.squareText(square())}</>}
          </Show>
        </span>
      }
    >
      <span
        data-blank={props.cell()?.points === 0 ? 'true' : undefined}
        class={styles['letter']}
        aria-hidden="true"
      >
        {props.cell()?.letter}
      </span>{' '}
      <Show when={props.board.showPoints !== false}>
        <span class={styles['points']} aria-hidden="true">
          {props.cell()?.points ?? ''}
        </span>
      </Show>
    </Show>
  );
}

function BoardCellAxes(props: {
  board: WordTileBoardProps;
  index: number;
  enlarged: boolean;
}): JSX.Element {
  return (
    <>
      <Show
        when={
          !props.enlarged && props.index % props.board.columnLabels.length === 0
        }
      >
        <span class={styles['coordinate']} data-axis="row" aria-hidden="true">
          {
            props.board.rowLabels[
              Math.floor(props.index / props.board.columnLabels.length)
            ]
          }
        </span>
      </Show>
      <Show
        when={!props.enlarged && props.index < props.board.columnLabels.length}
      >
        <span
          class={styles['coordinate']}
          data-axis="column"
          aria-hidden="true"
        >
          {props.board.columnLabels[props.index]}
        </span>
      </Show>
    </>
  );
}

function BoardCell(props: BoardCellProps): JSX.Element {
  const cue = useUiCue();
  const current = createMemo(() => props.cells()[props.index]);
  const cell = createMemo<WordTileBoardCell | undefined>((previous) => {
    const next = current();
    return previous?.state === 'empty' &&
      next?.state === 'empty' &&
      previous.label === next.label &&
      previous.square === next.square &&
      previous.id === next.id
      ? previous
      : next;
  });
  const arrived = createBoardArrival(
    () => cell()?.state === 'committed' || cell()?.state === 'recent'
  );
  return (
    <span class={styles['tile']}>
      <SdkButton
        type="button"
        class={`${styles['cell']} ${paint['wordSquare']}`}
        data-index={props.index}
        data-cell={cell()?.id}
        data-letter={cell()?.letter}
        data-testid={`${props.board.testId}-cell-${cell()?.id ?? ''}`}
        data-arrived={arrived() || undefined}
        data-state={cell()?.state ?? 'empty'}
        data-square={cell()?.square ?? 'none'}
        aria-label={cell()?.label}
        aria-disabled={current()?.enabled === true ? 'false' : 'true'}
        tabindex={props.focusable ? 0 : -1}
        onFocus={() => props.onFocusIndex(props.index)}
        onKeyDown={(event) => props.onKey(event, props.index)}
        onClick={() => activateCell(props, current(), cue)}
      >
        <CellContent board={props.board} cell={cell} />
      </SdkButton>
      <BoardCellAxes
        board={props.board}
        index={props.index}
        enlarged={props.enlarged}
      />
    </span>
  );
}

function BoardCorner(props: {
  board: WordTileBoardProps;
  onMap: (() => void) | undefined;
}) {
  return (
    <Show
      when={props.onMap}
      fallback={<span class={styles['axis-corner']} aria-hidden="true" />}
    >
      <SdkButton
        class={styles['axis-corner']}
        type="button"
        data-map-trigger=""
        data-testid={props.board.testId + '-view'}
        aria-label={t`Board map: find a square`}
        aria-haspopup="dialog"
        onClick={() => props.onMap?.()}
      >
        ▦
      </SdkButton>
    </Show>
  );
}

/** Coordinate headers and cells share one row-major keyboard index. */
export function BoardRows(props: {
  board: WordTileBoardProps;
  enlarged: boolean;
  cells: () => readonly WordTileBoardCell[];
  onMap: (() => void) | undefined;
  focusIndex: () => number;
  onFocusIndex: (index: number) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
}): JSX.Element {
  const focused = createProjection<Record<number, boolean>>((draft) => {
    const index = props.focusIndex();
    for (const key of Object.keys(draft)) draft[Number(key)] = false;
    draft[index] = true;
  }, {});
  return (
    <>
      <Show when={props.enlarged}>
        <BoardCorner board={props.board} onMap={props.onMap} />
        <For each={props.board.columnLabels}>
          {(label) => (
            <span class={styles['axis']} data-axis="column" aria-hidden="true">
              {label}
            </span>
          )}
        </For>
      </Show>
      <For each={props.board.rowLabels}>
        {(label, row) => (
          <>
            <Show when={props.enlarged}>
              <span class={styles['axis']} data-axis="row" aria-hidden="true">
                {label}
              </span>
            </Show>
            <For each={props.board.columnLabels}>
              {(_, column) => {
                const index = () =>
                  row() * props.board.columnLabels.length + column();
                return (
                  <BoardCell
                    board={props.board}
                    cells={props.cells}
                    index={index()}
                    focusable={focused[index()] === true}
                    enlarged={props.enlarged}
                    onFocusIndex={props.onFocusIndex}
                    onKey={props.onKey}
                  />
                );
              }}
            </For>
          </>
        )}
      </For>
    </>
  );
}
