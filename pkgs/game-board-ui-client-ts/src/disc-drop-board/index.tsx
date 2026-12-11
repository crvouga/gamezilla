import {
  createBoardArrival,
  useGameBoardPreview,
} from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { SwapText } from '@pkgs/ui-root-client-ts/swap-text';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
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
import styles from './disc-drop-board.module.css';
import { RackViewport } from './rack-gestures';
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
   * disc`): a short line under the columns, and the board's description
   * for assistive technology; `''` while someone else is to move, when the
   * line stays empty at its height, so the board never moves when the turn
   * changes. Leave it out when nobody is to move (the game is over).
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
  readonly inspection?: {
    enlarge: string;
    fit: string;
    guidance: string;
    columnLabel: (column: number, occupied: number, full: boolean) => string;
  };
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
 * A board of columns a disc drops down. Each column is one native,
 * full-height button (also a practical touch target) headed by its number.
 * The prompt (`Pick a column to drop your disc`) says what to do in one
 * line under the columns while it is the viewer's move, and describes the
 * board to assistive technology. While the board takes a drop the column
 * pointed at or focused takes a tint and its number a hollow ring in the
 * dropping side's colour, its landing cell shows a dashed, empty outline in
 * that colour. The prompt names the column (`Drop in
 * column 6`).
 * The last disc played falls into place (not under reduced motion), and
 * once four connect their outlines emphasize the win while every disc stays readable. As a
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
      aria-keyshortcuts={props.inspection ? 'I Escape' : undefined}
      aria-describedby={boardDescribedBy(
        isPrompting(props.prompt) && promptLine(),
        !thumbnail() && Boolean(props.keyboardHelp),
        promptId,
        keyboardHelpId
      )}
      data-board-drawing
      data-preview-cell={input.target() ?? -1}
      data-cells={JSON.stringify(props.cells)}
      data-won={String(props.winning.length > 0)}
      data-keyboard-help={String(input.keyboard())}
      data-inspecting={String(input.inspecting())}
      {...dataAttrs({ component: 'DiscDropBoard', testid: props.testId })}
      style={{ '--disc-columns': props.columns }}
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
      <Show when={!thumbnail() && props.inspection}>
        {(labels) => (
          <InspectionToggle
            label={input.inspecting() ? labels().fit : labels().enlarge}
            onToggle={input.toggleInspection}
          />
        )}
      </Show>
    </div>
  );
}

type BoardInput = ReturnType<typeof createBoardInput>;

function DiscColumns(props: {
  board: DiscDropBoardProps;
  input: BoardInput;
  thumbnail: boolean;
}): JSX.Element {
  return (
    <RackViewport
      board={props.board}
      enabled={!props.thumbnail && props.board.inspection !== undefined}
      preview={props.input.setPreview}
      inspect={props.input.setInspecting}
      commit={props.input.drop}
      register={props.input.registerInspection}
    >
      <For each={props.input.columns()}>
        {(column) => (
          <Column
            board={props.board}
            inspecting={props.input.inspecting()}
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
    !props.input.inspecting() &&
    isPrompting(props.board.prompt) &&
    props.board.interactive;
  return (
    <p
      id={props.id}
      data-turn={turn() ? props.board.active : undefined}
      class={`${styles['prompt']} text textCaption`}
      data-testid={`${props.board.testId}-prompt`}
    >
      <SwapText>{props.input.promptText() || '\u00a0'}</SwapText>
    </p>
  );
}

function InspectionToggle(props: {
  label: string;
  onToggle: () => void;
}): JSX.Element {
  const cue = useUiCue();
  return (
    <button
      tabindex={-1}
      aria-keyshortcuts="I Escape"
      type="button"
      class={styles['inspect']}
      onClick={() => {
        cue('tick');
        props.onToggle();
      }}
    >
      {props.label}
    </button>
  );
}

function createBoardInput(
  props: DiscDropBoardProps,
  root: () => HTMLDivElement | undefined
) {
  let toggle: (() => void) | undefined;
  const [inspecting, setInspecting] = createSignal(false);
  const [preview, setPreview] = createSignal<number | null>(null);
  const { focused, focus, tabStop, keyboard } = createColumnFocus(() =>
    setPreview(null)
  );
  const columns = createMemo(() =>
    Array.from({ length: props.columns }, (_, n) => n)
  );
  const target = () => {
    const column = preview() ?? focused() ?? props.chosen ?? null;
    return !inspecting() && props.interactive && column !== null && column >= 0
      ? landing(props, column)
      : null;
  };
  const promptText = (): string =>
    inspecting()
      ? (props.inspection?.guidance ?? '')
      : boardPrompt(props, target(), preview() ?? focused());
  const navigate = (event: KeyboardEvent, column: number): void => {
    const key = event.key;
    if (key === 'Enter' || key === ' ') {
      focus(column, true);
      return;
    }
    const next = nextColumn(key, column, props.columns);
    if (next === null) return;
    event.preventDefault();
    root()
      ?.querySelector<HTMLButtonElement>(`[data-column="${next}"]`)
      ?.focus();
  };
  return {
    registerInspection(action: () => void) {
      toggle = action;
    },
    toggleInspection: () => toggle?.(),
    drop(column: number) {
      if (landing(props, column) !== null) props.onDrop(column);
    },
    inspecting,
    setInspecting,
    setPreview,
    focus,
    tabStop,
    keyboard,
    columns,
    target,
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

function createColumnFocus(clearPreview: () => void) {
  const [focused, setFocused] = createSignal<number | null>(null);
  const [tabStop, setTabStop] = createSignal(0);
  const [keyboard, setKeyboard] = createSignal(false);
  const focus = (column: number | null, fromKeyboard = false): void => {
    setFocused(column);
    setKeyboard(column !== null && fromKeyboard);
    if (column !== null) {
      clearPreview();
      setTabStop(column);
    }
  };
  return { focused, focus, tabStop, keyboard };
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
  if (
    props.interactive &&
    isPrompting(props.prompt) &&
    column !== null &&
    column >= 0 &&
    at === null
  )
    return fullColumnText(props, column);
  return previewText(props, at);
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
      data-arrived={(props.board.animated !== false && arrived()) || undefined}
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

function columnShortcuts(inspecting: boolean, interactive: boolean): string {
  if (inspecting) return 'ArrowLeft ArrowRight ArrowUp ArrowDown Escape';
  return interactive
    ? 'ArrowLeft ArrowRight Home End Enter Space'
    : 'ArrowLeft ArrowRight Home End';
}

function columnAriaLabel(
  props: ColumnProps,
  occupied: number,
  full: boolean
): string {
  const label = props.inspecting
    ? (props.board.inspection?.columnLabel ?? props.board.columnLabel)
    : props.board.columnLabel;
  return label(props.column, occupied, full);
}

type ColumnButtonProps = ColumnProps & {
  rows: () => number[];
  descriptionId: string;
};

function ColumnButton(props: ColumnButtonProps): JSX.Element {
  const full = () => landing(props.board, props.column) === null;
  const occupied = () => occupiedCount(props.board, props.column, props.rows());
  const previewed = () =>
    props.target !== null &&
    props.target % props.board.columns === props.column;
  return (
    <SdkButton
      aria-describedby={props.descriptionId}
      tabindex={props.tabStop ? 0 : -1}
      aria-keyshortcuts={columnShortcuts(
        props.inspecting,
        props.board.interactive
      )}
      type="button"
      class={styles['column']}
      data-column={props.column}
      data-testid={props.board.columnTestId(props.column)}
      aria-label={columnAriaLabel(props, occupied(), full())}
      aria-disabled={ariaBoolean(
        props.inspecting || !props.board.interactive || full()
      )}
      data-full={String(full())}
      data-previewed={String(previewed())}
      onPointerEnter={() => props.preview(props.column)}
      onPointerLeave={() => props.preview(null)}
      onPointerCancel={() => props.preview(null)}
      onFocus={(event) =>
        props.focus(props.column, focusVisible(event.currentTarget))
      }
      onBlur={() => props.focus(null)}
      onKeyDown={(event) => props.navigate(event, props.column)}
      onClick={() => {
        if (!props.inspecting && props.board.interactive && !full())
          props.board.onDrop(props.column);
      }}
    >
      <ColumnFill
        board={props.board}
        column={props.column}
        rows={props.rows}
        thumbnail={props.thumbnail}
        target={props.target}
        previewed={previewed()}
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

function nextColumn(key: string, column: number, count: number): number | null {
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
