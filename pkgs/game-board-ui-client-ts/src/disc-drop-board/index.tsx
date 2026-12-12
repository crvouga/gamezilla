import { useGameBoardPreview } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { rackPaint } from '@pkgs/game-ui-client-ts/game-tile/board-art';
import { SwapText } from '@pkgs/ui-root-client-ts/text';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  Show,
} from 'solid-js';
import { createColumnFocus, focusVisible, nextColumn } from './column-focus';
import { DiscCell } from './disc-cell';
import styles from './disc-drop-board.module.css';
import { RackViewport } from './rack-gestures';
import { WinningLine } from './winning-line';
export type DiscDropBoardProps = {
  readonly cells: readonly number[];
  readonly columns: number;
  readonly rows: number;
  readonly active: number;
  readonly winning: readonly number[];
  readonly interactive: boolean;
  readonly lastCell?: number | undefined;
  readonly chosen?: number | null | undefined;
  readonly animated?: boolean | undefined;
  readonly label: string;
  /**
   * What to do while the board takes a drop (`Pick a column to drop your
   * disc`): the board's description for assistive technology; `''` while
   * someone else is to move. Leave it out when nobody is to move (the game is over).
   */
  readonly prompt?: string | undefined;
  /**
   * The prompt while a column is pointed at or focused and would take the
   * disc (`Drop in column 6`), so the person reads where it will go before
   * they let go. Leave it out to keep `prompt` throughout.
   */
  readonly previewPrompt?: ((column: number) => string) | undefined;
  /**
   * The game is over: the board scrolls, by as little as it takes, to be
   * fully in view, so the deciding discs are never below the fold.
   */
  readonly finished?: boolean | undefined;
  /** Keyboard guidance, revealed on keyboard focus and described to assistive technology. */
  readonly keyboardHelp?: string | undefined;
  /** Explain a full column and how to choose another while it is targeted. */
  readonly fullColumnPrompt?: ((column: number) => string) | undefined;
  readonly testId: string;
  readonly columnTestId: (column: number) => string;
  readonly cellLabel: (column: number, row: number, disc: number) => string;
  readonly columnLabel: (
    column: number,
    occupied: number,
    full: boolean
  ) => string;
  readonly onDrop: (column: number) => void;
};
/**
 * A flat rack of columns a disc drops down. Each column is one native,
 * full-height button (also a practical touch target). The prompt (`Pick a
 * column to drop your disc`) and the column numbers
 * are for assistive technology only, so the rack stands alone; keyboard
 * help and the refusal of a full column show over it while they apply.
 * While the board takes a drop the column pointed at or focused takes a
 * tint, and its landing cell shows a dashed, empty outline in the dropping
 * side's colour.
 * The last disc played falls into place (not under reduced motion), and
 * once four connect they sit in white sockets while every disc stays readable. As a
 * `GameBoardStage` preview (a game still being set up) it draws only its
 * discs: no prompt or numbers.
 */
export function DiscDropBoard(props: DiscDropBoardProps): JSX.Element {
  const promptId = createUniqueId();
  const keyboardHelpId = createUniqueId();
  const thumbnail = useGameBoardPreview();
  const promptLine = (): boolean => props.prompt !== undefined && !thumbnail();
  let root: HTMLDivElement | undefined;
  const input = createBoardInput(props, () => root);
  createFinishReveal(
    () => props.finished === true && !thumbnail(),
    () => root
  );
  return (
    <div
      ref={root}
      class={styles['board']}
      data-game-surface="connect-four"
      role="group"
      aria-label={props.label}
      aria-describedby={boardDescribedBy(
        promptLine() && isPrompting(props.prompt),
        !thumbnail() && Boolean(props.keyboardHelp),
        promptId,
        keyboardHelpId
      )}
      data-board-drawing
      data-board-sizing="width"
      data-preview-cell={input.target() ?? -1}
      data-cells={JSON.stringify(props.cells)}
      data-playable={String(props.interactive && !thumbnail())}
      data-won={String(props.winning.length > 0)}
      data-keyboard-help={String(input.keyboard())}
      {...dataAttrs({ component: 'DiscDropBoard', testid: props.testId })}
      style={rackStyle(props.columns, props.rows)}
    >
      <Show when={promptLine()}>
        <BoardPrompt board={props} input={input} id={promptId} />
      </Show>
      <KeyboardHelp
        id={keyboardHelpId}
        text={thumbnail() ? undefined : props.keyboardHelp}
        testId={props.testId}
      />
      <DiscColumns board={props} input={input} thumbnail={thumbnail()} />
    </div>
  );
}

const rackStyle = (columns: number, rows: number) => ({
  '--disc-rows': rows,
  '--disc-columns': columns,
  '--disc-hole': rackPaint.hole,
  '--disc-rack': rackPaint.surface,
  '--disc-red': rackPaint.red,
  '--disc-gold': rackPaint.gold,
  '--disc-circle': rackPaint.circle,
  '--disc-diamond': rackPaint.diamond,
});

type BoardInput = ReturnType<typeof createBoardInput>;

function DiscColumns(props: {
  board: DiscDropBoardProps;
  input: BoardInput;
  thumbnail: boolean;
}): JSX.Element {
  return (
    <RackViewport
      board={props.board}
      enabled={!props.thumbnail && props.board.interactive}
      preview={props.input.setPreview}
      commit={props.input.drop}
    >
      <Show when={props.board.winning.length >= 4}>
        <WinningLine
          winning={props.board.winning}
          columns={props.board.columns}
          rows={props.board.rows}
        />
      </Show>
      <For each={props.input.columns()}>
        {(column) => (
          <Column
            board={props.board}
            column={column}
            thumbnail={props.thumbnail}
            target={props.input.target()}
            preview={props.input.setPreview}
            focus={props.input.focus}
            navigate={props.input.navigate}
            tabStop={props.input.tabStop() === column}
          />
        )}
      </For>
    </RackViewport>
  );
}

function isPrompting(prompt: string | undefined): boolean {
  return (prompt ?? '').length > 0;
}

function boardDescribedBy(
  promptShown: boolean,
  helpShown: boolean,
  promptId: string,
  keyboardHelpId: string
): string | undefined {
  return describedBy(
    promptShown ? promptId : undefined,
    helpShown ? keyboardHelpId : undefined
  );
}

function BoardPrompt(props: {
  board: DiscDropBoardProps;
  input: BoardInput;
  id: string;
}): JSX.Element {
  const turn = (): boolean =>
    isPrompting(props.board.prompt) && props.board.interactive;
  return (
    <p
      id={props.id}
      data-turn={turn() ? props.board.active : undefined}
      data-notice={String(props.input.refusing())}
      class={`${styles['prompt']} text textCaption`}
      data-testid={`${props.board.testId}-prompt`}
    >
      <SwapText>{props.input.promptText() || '\u00a0'}</SwapText>
    </p>
  );
}

function focusColumn(root: HTMLDivElement | undefined, column: number): void {
  root?.querySelector<HTMLButtonElement>(`[data-column="${column}"]`)?.focus();
}

function createBoardInput(
  props: DiscDropBoardProps,
  root: () => HTMLDivElement | undefined
) {
  const [preview, setPreview] = createSignal<number | null>(null);
  const keys = createColumnFocus(() => setPreview(null));
  const { focused, focus } = keys;
  const columns = createMemo(() =>
    Array.from({ length: props.columns }, (_, n) => n)
  );
  const target = createMemo(() => {
    const column = preview() ?? focused() ?? props.chosen ?? null;
    return props.interactive && column !== null && column >= 0
      ? landing(props, column)
      : null;
  });
  const refusing = (): boolean =>
    isRefusing(props, target(), preview() ?? focused()) &&
    props.fullColumnPrompt !== undefined;
  const promptText = (): string =>
    boardPrompt(props, target(), preview() ?? focused());
  const navigate = (event: KeyboardEvent, column: number): void => {
    const key = event.key;
    if (key === 'Enter' || key === ' ') {
      focus(column, true);
      return;
    }
    const next = nextColumn(key, column, props.columns);
    if (next === null) return;
    event.preventDefault();
    focusColumn(root(), next);
  };
  return {
    drop(column: number) {
      if (landing(props, column) !== null) props.onDrop(column);
    },
    setPreview,
    ...keys,
    columns,
    target,
    refusing,
    promptText,
    navigate,
  };
}

function KeyboardHelp(props: {
  id: string;
  text: string | undefined;
  testId: string;
}): JSX.Element {
  return (
    <Show when={props.text} keyed>
      {(text) => (
        <p
          id={props.id}
          class={`${styles['keyboardHelp']} text textCaption`}
          data-testid={`${props.testId}-keyboard-help`}
        >
          {text}
        </p>
      )}
    </Show>
  );
}

function describedBy(...ids: (string | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

function createFinishReveal(
  finished: () => boolean,
  board: () => HTMLElement | undefined
): void {
  createEffect(finished, (over) => {
    if (over) board()?.scrollIntoView({ block: 'nearest' });
  });
}

function boardPrompt(
  props: DiscDropBoardProps,
  at: number | null,
  column: number | null
): string {
  return column !== null && isRefusing(props, at, column)
    ? fullColumnText(props, column)
    : previewText(props, at);
}

function isRefusing(
  props: DiscDropBoardProps,
  at: number | null,
  column: number | null
): boolean {
  return (
    props.interactive &&
    isPrompting(props.prompt) &&
    column !== null &&
    column >= 0 &&
    at === null
  );
}

function fullColumnText(props: DiscDropBoardProps, column: number): string {
  return props.fullColumnPrompt?.(column) ?? props.prompt ?? '';
}

function previewText(props: DiscDropBoardProps, at: number | null): string {
  const named = props.previewPrompt;
  return at !== null && named !== undefined && isPrompting(props.prompt)
    ? named(at % props.columns)
    : (props.prompt ?? '');
}

function landing(board: DiscDropBoardProps, column: number): number | null {
  for (let row = 0; row < board.rows; row++)
    if (board.cells[row * board.columns + column] === 0)
      return row * board.columns + column;
  return null;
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
      <span>{props.column + 1}</span>
    </span>
  );
}

type ColumnProps = {
  board: DiscDropBoardProps;
  column: number;
  thumbnail: boolean;
  tabStop: boolean;
  target: number | null;
  preview: (column: number | null) => void;
  focus: (column: number | null, fromKeyboard?: boolean) => void;
  navigate: (event: KeyboardEvent, column: number) => void;
};

function Column(props: ColumnProps): JSX.Element {
  const descriptionId = createUniqueId();
  const rows = createMemo(() => {
    const count = props.board.rows;
    return Array.from({ length: count }, (_, n) => count - n - 1);
  });
  return (
    <>
      <ColumnButton {...props} rows={rows} descriptionId={descriptionId} />
      <ColumnDescription
        board={props.board}
        column={props.column}
        rows={rows}
        id={descriptionId}
      />
    </>
  );
}

function occupiedCount(
  board: DiscDropBoardProps,
  column: number,
  rows: readonly number[]
): number {
  return rows.filter((row) => board.cells[row * board.columns + column] !== 0)
    .length;
}

function columnShortcuts(interactive: boolean): string {
  return interactive
    ? 'ArrowLeft ArrowRight Home End Enter Space'
    : 'ArrowLeft ArrowRight Home End';
}

type ColumnButtonProps = ColumnProps & {
  rows: () => number[];
  descriptionId: string;
};

function ColumnButton(props: ColumnButtonProps): JSX.Element {
  const full = createMemo(() => landing(props.board, props.column) === null);
  const occupied = () => occupiedCount(props.board, props.column, props.rows());
  const destination = createMemo(() =>
    props.target !== null && props.target % props.board.columns === props.column
      ? props.target
      : null
  );
  return (
    <SdkButton
      aria-describedby={props.descriptionId}
      tabindex={props.tabStop ? 0 : -1}
      aria-keyshortcuts={columnShortcuts(props.board.interactive && !full())}
      type="button"
      class={styles['column']}
      data-column={props.column}
      data-testid={props.board.columnTestId(props.column)}
      aria-label={props.board.columnLabel(props.column, occupied(), full())}
      aria-disabled={ariaBoolean(!props.board.interactive || full())}
      data-full={String(full())}
      data-previewed={String(destination() !== null)}
      onPointerMove={(event) => {
        if (!event.buttons && event.pointerType !== 'touch')
          props.preview(props.column);
      }}
      onPointerLeave={() => props.preview(null)}
      onPointerCancel={() => props.preview(null)}
      onFocus={(event) =>
        props.focus(props.column, focusVisible(event.currentTarget))
      }
      onBlur={() => props.focus(null)}
      onKeyDown={(event) => props.navigate(event, props.column)}
      onClick={() => {
        if (props.board.interactive && !full())
          props.board.onDrop(props.column);
      }}
    >
      <ColumnFill
        board={props.board}
        column={props.column}
        rows={props.rows}
        thumbnail={props.thumbnail}
        target={destination()}
        previewed={destination() !== null}
      />
    </SdkButton>
  );
}

function ColumnFill(props: {
  board: DiscDropBoardProps;
  column: number;
  rows: () => number[];
  thumbnail: boolean;
  target: number | null;
  previewed: boolean;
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
      <For each={props.rows()}>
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
  rows: () => number[];
  id: string;
}): JSX.Element {
  return (
    <span id={props.id} class={styles['hidden']}>
      {props
        .rows()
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
