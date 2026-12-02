import { createBoardArrival } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, createUniqueId, For, Show } from 'solid-js';
import styles from './disc-drop-board.module.css';
import type { DiscDropBoardProps } from './index';

export function landing(
  board: DiscDropBoardProps,
  column: number
): number | null {
  for (let row = 0; row < board.rows; row++)
    if (board.cells[row * board.columns + column] === 0)
      return row * board.columns + column;
  return null;
}

function DiscCell(props: {
  board: DiscDropBoardProps;
  column: number;
  row: number;
  target: number | null;
}): JSX.Element {
  const index = () => props.row * props.board.columns + props.column;
  const disc = () => props.board.cells[index()] ?? 0;
  const arrived = createBoardArrival(() => disc() !== 0);
  const marker = () => (disc() !== 0 ? discMark(disc()) : '');
  return (
    <span
      class={styles['cell']}
      data-testid={`${props.board.testId}-cell-${index()}`}
      data-cell={index()}
      data-disc={disc()}
      data-arrived={arrived() || undefined}
      data-preview={String(props.target === index())}
      data-preview-disc={props.target === index() ? props.board.active : 0}
      data-winning={String(props.board.winning.includes(index()))}
      data-last={String(props.board.lastCell === index() && disc() !== 0)}
      style={{ '--disc-distance': `${-(props.board.rows - props.row) * 100}%` }}
    >
      <span class={styles['disc']} aria-hidden="true">
        {marker()}
      </span>
    </span>
  );
}
function discMark(disc: number): string {
  return disc === 1 ? '●' : disc === 2 ? '◆' : '';
}

function DropMarker(props: {
  board: DiscDropBoardProps;
  column: number;
  previewed: boolean;
}): JSX.Element {
  return (
    <span
      class={styles['drop']}
      data-disc={props.previewed ? props.board.active : 0}
      aria-hidden="true"
    >
      <span class={`${styles['number']} text textCaption`}>
        {props.column + 1}
      </span>
    </span>
  );
}

function columnRows(board: DiscDropBoardProps): number[] {
  return Array.from({ length: board.rows }, (_, n) => board.rows - n - 1);
}

function columnLabelText(
  board: DiscDropBoardProps,
  inspecting: boolean,
  column: number,
  state: Pick<ColumnState, 'full' | 'occupied'>
): string {
  const labeler = inspecting
    ? (board.inspection?.columnLabel ?? board.columnLabel)
    : board.columnLabel;
  return labeler(column, state.occupied, state.full);
}

function columnKeyshortcuts(inspecting: boolean, interactive: boolean): string {
  if (inspecting) return 'ArrowLeft ArrowRight ArrowUp ArrowDown Escape';
  return interactive
    ? 'ArrowLeft ArrowRight Home End Enter Space'
    : 'ArrowLeft ArrowRight Home End';
}

function ColumnCells(props: {
  board: DiscDropBoardProps;
  column: number;
  rows: readonly number[];
  previewed: boolean;
  thumbnail: boolean;
  target: number | null;
}): JSX.Element {
  return (
    <>
      <Show when={!props.thumbnail}>
        <DropMarker
          board={props.board}
          column={props.column}
          previewed={props.previewed}
        />
      </Show>
      <For each={props.rows}>
        {(row) => (
          <DiscCell
            board={props.board}
            column={props.column}
            row={row}
            target={props.target}
          />
        )}
      </For>
    </>
  );
}

function ColumnDescription(props: {
  board: DiscDropBoardProps;
  column: number;
  rows: readonly number[];
  id: string;
}): JSX.Element {
  return (
    <span id={props.id} class={styles['hidden']}>
      {props.rows
        .map((row) =>
          props.board.cellLabel(
            props.column,
            row,
            props.board.cells[row * props.board.columns + props.column] ?? 0
          )
        )
        .join('. ')}
    </span>
  );
}

type ColumnProps = {
  board: DiscDropBoardProps;
  column: number;
  inspecting: boolean;
  thumbnail: boolean;
  tabStop: boolean;
  target: number | null;
  preview: (column: number | null) => void;
  focus: (column: number | null, fromKeyboard?: boolean) => void;
  navigate: (event: KeyboardEvent, column: number) => void;
};

type ColumnState = {
  readonly full: boolean;
  readonly occupied: number;
  readonly previewed: boolean;
};

function ColumnButton(
  props: ColumnProps &
    ColumnState & { descriptionId: string; children: JSX.Element }
): JSX.Element {
  return (
    <SdkButton
      aria-describedby={props.descriptionId}
      tabindex={props.tabStop ? 0 : -1}
      aria-keyshortcuts={columnKeyshortcuts(
        props.inspecting,
        props.board.interactive
      )}
      type="button"
      class={styles['column']}
      data-column={props.column}
      data-testid={props.board.columnTestId(props.column)}
      aria-label={columnLabelText(
        props.board,
        props.inspecting,
        props.column,
        props
      )}
      aria-disabled={ariaBoolean(
        props.inspecting || !props.board.interactive || props.full
      )}
      data-full={String(props.full)}
      data-previewed={String(props.previewed)}
      onPointerEnter={() => props.preview(props.column)}
      onPointerLeave={() => props.preview(null)}
      onPointerCancel={() => props.preview(null)}
      onFocus={(event) =>
        props.focus(props.column, focusVisible(event.currentTarget))
      }
      onBlur={() => props.focus(null)}
      onKeyDown={(event) => props.navigate(event, props.column)}
      onClick={() => {
        if (!props.inspecting && props.board.interactive && !props.full)
          props.board.onDrop(props.column);
      }}
    >
      {props.children}
    </SdkButton>
  );
}

export function Column(props: ColumnProps): JSX.Element {
  const descriptionId = createUniqueId();
  const rows = createMemo(() => columnRows(props.board));
  const state = createMemo<ColumnState>(() => ({
    full: landing(props.board, props.column) === null,
    occupied: rows().filter(
      (row) => props.board.cells[row * props.board.columns + props.column] !== 0
    ).length,
    previewed:
      props.target !== null &&
      props.target % props.board.columns === props.column,
  }));
  return (
    <>
      <ColumnButton
        {...props}
        descriptionId={descriptionId}
        full={state().full}
        occupied={state().occupied}
        previewed={state().previewed}
      >
        <ColumnCells
          board={props.board}
          column={props.column}
          rows={rows()}
          previewed={state().previewed}
          thumbnail={props.thumbnail}
          target={props.target}
        />
      </ColumnButton>
      <ColumnDescription
        board={props.board}
        column={props.column}
        rows={rows()}
        id={descriptionId}
      />
    </>
  );
}

export function nextColumn(
  key: string,
  column: number,
  count: number
): number | null {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return null;
  return key === 'Home'
    ? 0
    : key === 'End'
      ? count - 1
      : (column + (key === 'ArrowRight' ? 1 : count - 1)) % count;
}

function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}
