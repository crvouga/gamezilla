import { useGameBoardPreview } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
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
import { Column, landing, nextColumn } from './columns';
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
type InspectionLabels = NonNullable<DiscDropBoardProps['inspection']>;

function turnOf(
  props: DiscDropBoardProps,
  inspecting: boolean,
  prompting: boolean
): number | undefined {
  return !inspecting && prompting && props.interactive
    ? props.active
    : undefined;
}

function keyboardHelpDescription(
  thumbnail: boolean,
  keyboardHelp: string | undefined,
  id: string
): string | undefined {
  return !thumbnail && keyboardHelp ? id : undefined;
}

type BoardInput = ReturnType<typeof createBoardInput>;

function ColumnRack(props: {
  board: DiscDropBoardProps;
  input: BoardInput;
  thumbnail: boolean;
  enabled: boolean;
}): JSX.Element {
  return (
    <RackViewport
      board={props.board}
      enabled={props.enabled}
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

function InspectControl(props: {
  labels: InspectionLabels | undefined;
  thumbnail: boolean;
  input: BoardInput;
}): JSX.Element {
  return (
    <Show when={!props.thumbnail && props.labels}>
      {(labels) => (
        <InspectToggle
          labels={labels()}
          inspecting={props.input.inspecting()}
          onToggle={props.input.toggleInspection}
        />
      )}
    </Show>
  );
}

function BoardPrompt(props: {
  id: string;
  testId: string;
  text: string;
  turn: number | undefined;
}): JSX.Element {
  return (
    <p
      id={props.id}
      data-turn={props.turn}
      class={`${styles['prompt']} text textCaption`}
      data-testid={`${props.testId}-prompt`}
    >
      {props.text || '\u00a0'}
    </p>
  );
}

function InspectToggle(props: {
  labels: InspectionLabels;
  inspecting: boolean;
  onToggle: () => void;
}): JSX.Element {
  return (
    <button
      tabindex={-1}
      aria-keyshortcuts="I Escape"
      type="button"
      class={styles['inspect']}
      onClick={() => props.onToggle()}
    >
      {props.inspecting ? props.labels.fit : props.labels.enlarge}
    </button>
  );
}

export function DiscDropBoard(props: DiscDropBoardProps): JSX.Element {
  const promptId = createUniqueId();
  const keyboardHelpId = createUniqueId();
  const thumbnail = useGameBoardPreview();
  const prompting = (): boolean => (props.prompt ?? '').length > 0;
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
      role="group"
      aria-label={props.label}
      aria-keyshortcuts={props.inspection ? 'I Escape' : undefined}
      aria-describedby={describedBy(
        prompting() && promptLine() ? promptId : undefined,
        keyboardHelpDescription(thumbnail(), props.keyboardHelp, keyboardHelpId)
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
        <BoardPrompt
          id={promptId}
          testId={props.testId}
          text={input.promptText()}
          turn={turnOf(props, input.inspecting(), prompting())}
        />
      </Show>
      <KeyboardHelp
        id={keyboardHelpId}
        text={thumbnail() ? undefined : props.keyboardHelp}
        testId={props.testId}
      />
      <ColumnRack
        board={props}
        input={input}
        thumbnail={thumbnail()}
        enabled={!thumbnail() && props.inspection !== undefined}
      />
      <InspectControl
        labels={props.inspection}
        thumbnail={thumbnail()}
        input={input}
      />
    </div>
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
    const column = preview() ?? focused();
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
    <Show when={props.text}>
      <p
        id={props.id}
        class={`${styles['keyboardHelp']} text textCaption`}
        data-testid={`${props.testId}-keyboard-help`}
      >
        {props.text}
      </p>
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

function fullColumnTarget(
  props: DiscDropBoardProps,
  at: number | null,
  column: number | null,
  prompting: boolean
): number | null {
  if (
    props.interactive &&
    prompting &&
    at === null &&
    column !== null &&
    column >= 0
  )
    return column;
  return null;
}

function boardPrompt(
  props: DiscDropBoardProps,
  at: number | null,
  column: number | null
): string {
  const prompt = props.prompt ?? '';
  const fullColumn = fullColumnTarget(props, at, column, prompt.length > 0);
  if (fullColumn !== null)
    return props.fullColumnPrompt?.(fullColumn) ?? prompt;
  if (at !== null && prompt.length > 0 && props.previewPrompt !== undefined)
    return props.previewPrompt(at % props.columns);
  return prompt;
}
