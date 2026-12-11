import type { MoveGrade } from '@pkgs/turn-game-shared-ts/game-coach';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createEffect, createMemo, For, onSettled, Show } from 'solid-js';
import { type GameSeatLook, GameSeatSwatch } from '../game-seat-swatch/index';
import { MoveGradeMark } from '../move-grade/index';
import styles from './game-move-list.module.css';

export type GameMoveListEntry = {
  readonly ply: number;
  readonly label: string;
  readonly swatch?: GameSeatLook | undefined;
  readonly grade?: MoveGrade | undefined;
  readonly accessibleName: string;
  readonly testId?: string | undefined;
};

export type GameMoveListProps = {
  /** The listed moves, in order; a long game's latest only. */
  moves: readonly GameMoveListEntry[];
  /**
   * Moves per numbered turn: the seats in rotation (2 for chess:
   * `1 e4 e5`); 1 numbers every move.
   */
  perTurn: number;
  /** The ply shown on the board; its move is marked. */
  current: number;
  onSelect: (ply: number) => void;
  /**
   * `turn`: only the turn holding the shown move, whole and centred (inside
   * a `MoveStrip`), so a phone never shows a cut-off move; `table`: a turn
   * per line, its moves in columns, scrolling down past the latest few.
   */
  layout: 'turn' | 'table';
  'aria-label': string;
  /** Before the first turn, inside the list: how many earlier moves are not listed. */
  leading?: JSX.Element | undefined;
  /**
   * The word that names every move once, when the game's notation alone
   * is a bare number (`Column`): the `table`'s heading over its move
   * columns, and after the `turn` strip's turn label. The moves stay bare
   * (`● 4`) wherever the record shows them, so the word never repeats.
   */
  heading?: string | undefined;
  /**
   * The key a `table` laid out as one line over a phone's board shows in
   * place of `heading` (`Moves`): the line holds whole moves, not columns.
   * Each move then says its word in its own name (`Move 9 · column 7`).
   */
  stripKey?: string | undefined;
  /**
   * `turn` only: the shown turn's number in words (`Move 4`), so a strip
   * under a phone's board never leaves a bare number beside the moves.
   */
  turnLabel?: ((turn: number) => JSX.Element) | undefined;
  /**
   * `turn` only: a turn too long for its line (`Move 4 ● G2 hit ● C4 miss`
   * on a phone) wraps between its moves onto a second line, every move
   * whole, instead of running past the strip's edge. For a `MoveStrip`
   * with `overflow="wrap"`.
   */
  wrap?: boolean | undefined;
  /**
   * The record takes no more moves (the game is over): a wrapping turn
   * keeps no room for moves still to come, so a finished game's last,
   * partial turn is one line, not a line and an empty one.
   */
  ended?: boolean | undefined;
  /**
   * `turn` only, with no moves yet: `label` (`No moves yet.`) shown over an
   * unseen, inert first turn of `sample` moves, so a wrapping strip already
   * has the height its first turn will take and nothing under it moves when
   * the first move lands.
   */
  emptyTurn?:
    | {
        readonly sample: readonly GameMoveListEntry[];
        readonly label: JSX.Element;
      }
    | undefined;
  dataSet?: ComponentDataSet | undefined;
};

type Turn = {
  readonly number: number;
  readonly moves: readonly GameMoveListEntry[];
};

function turnOf(ply: number, perTurn: number): number {
  return Math.ceil(Math.max(1, ply) / Math.max(1, perTurn));
}

function turnsOf(
  moves: readonly GameMoveListEntry[],
  perTurn: number
): readonly Turn[] {
  const size = Math.max(1, perTurn);
  const turns: { number: number; moves: GameMoveListEntry[] }[] = [];
  for (const move of moves) {
    const number = turnOf(move.ply, size);
    const last = turns.at(-1);
    if (last?.number === number) last.moves.push(move);
    else turns.push({ number, moves: [move] });
  }
  return turns;
}

function MoveButton(props: {
  readonly move: GameMoveListEntry;
  readonly layout: GameMoveListProps['layout'];
  readonly perTurn: number;
  readonly current: boolean;
  readonly onSelect: (ply: number) => void;
}): JSX.Element {
  const cue = useUiCue();
  const column = (): number =>
    ((props.move.ply - 1) % Math.max(1, props.perTurn)) + 2;
  return (
    <span class={styles['move']} style={{ '--move-column': String(column()) }}>
      <Show when={props.move.swatch}>
        {(look) => <GameSeatSwatch look={look()} />}
      </Show>
      <SdkButton
        type="button"
        class={`${styles['moveButton']} text textLabel`}
        data-current={String(props.current)}
        aria-current={props.current ? 'step' : undefined}
        aria-label={props.move.accessibleName}
        title={props.move.accessibleName}
        data-testid={props.move.testId}
        onClick={() => {
          cue('pick');
          props.onSelect(props.move.ply);
        }}
      >
        {props.move.label}
        <Show when={props.move.grade}>
          {(grade) => <MoveGradeMark grade={grade()} size="sm" />}
        </Show>
      </SdkButton>
    </span>
  );
}

function scrollMarkedIntoView(root: HTMLElement): void {
  const marked = root.querySelector<HTMLElement>('[aria-current="step"]');
  if (marked === null) return;
  const box = root.getBoundingClientRect();
  const move = (marked.closest('li') ?? marked).getBoundingClientRect();
  const rows = root.querySelector<HTMLElement>(`:scope > .${styles['turns']}`);
  const column =
    rows !== null && /(auto|scroll)/.test(getComputedStyle(rows).overflowY)
      ? rows
      : root;
  const frame = column.getBoundingClientRect();
  if (move.bottom > frame.bottom)
    column.scrollTop += Math.ceil(move.bottom - frame.bottom);
  else if (move.top < frame.top)
    column.scrollTop -= Math.ceil(frame.top - move.top);
  if (column !== root) wholeTopRow(column);
  if (move.right > box.right)
    root.scrollLeft += Math.ceil(move.right - box.right);
  else if (move.left < keyEdge(root, box.left))
    root.scrollLeft -= Math.ceil(keyEdge(root, box.left) - move.left);
}

function hideCutByKey(root: HTMLElement): void {
  const key = stripKey(root);
  if (key === null) return;
  const edge = key.getBoundingClientRect().right;
  const turns = [...root.querySelectorAll<HTMLElement>('li')];
  const cut = turns.map((turn) => turn.getBoundingClientRect().left < edge);
  turns.forEach((turn, index) => {
    turn.dataset['underKey'] = String(cut[index]);
  });
}

function markMoreAfter(root: HTMLElement): void {
  const reversed = getComputedStyle(root).flexDirection === 'row-reverse';
  const after = reversed
    ? -root.scrollLeft
    : root.scrollWidth - root.clientWidth - root.scrollLeft;
  root.dataset['moreAfter'] = String(after > 1);
}

function wholeTopRow(rows: HTMLElement): void {
  const top = rows.getBoundingClientRect().top;
  const cut = [...rows.querySelectorAll<HTMLElement>(':scope > li')].find(
    (row) => {
      const box = row.getBoundingClientRect();
      return box.top < top - 0.5 && box.bottom > top;
    }
  );
  const next = cut?.nextElementSibling;
  if (next === null || next === undefined) return;
  const past = Math.ceil(next.getBoundingClientRect().top - top);
  const room = rows.scrollHeight - rows.clientHeight - rows.scrollTop;
  if (room < past) rows.style.setProperty('--rows-end', `${past - room}px`);
  rows.scrollTop += past;
}

function forgetMadeRoom(root: HTMLElement): void {
  root.style.removeProperty('--strip-end');
  root
    .querySelector<HTMLElement>(`:scope > .${styles['turns']}`)
    ?.style.removeProperty('--rows-end');
}

function stripKey(root: HTMLElement): HTMLElement | null {
  const key = root.querySelector<HTMLElement>(`:scope > .${styles['heading']}`);
  if (key === null || getComputedStyle(key).position !== 'sticky') return null;
  return getComputedStyle(root).flexDirection.startsWith('row') ? key : null;
}

function alignPastKey(root: HTMLElement): void {
  const key = stripKey(root);
  if (key === null) return;
  const edge = keyEdge(root, 0);
  const keyRight = key.getBoundingClientRect().right;
  const turns = [...root.querySelectorAll<HTMLElement>('li')];
  const at = turns.findIndex((turn) => {
    const box = turn.getBoundingClientRect();
    return box.left < edge - 1 && box.right > keyRight;
  });
  const cut = turns[at];
  if (cut === undefined) return;
  const next = turns[at + 1];
  const past = (): number =>
    Math.ceil(
      next === undefined
        ? cut.getBoundingClientRect().right - keyRight
        : next.getBoundingClientRect().left - edge
    );
  const needed = past();
  if (needed <= 0) return;
  const reversed = getComputedStyle(root).flexDirection === 'row-reverse';
  const room = reversed
    ? -root.scrollLeft
    : root.scrollWidth - root.clientWidth - root.scrollLeft;
  if (room < needed)
    root.style.setProperty('--strip-end', `${needed - room}px`);
  root.scrollLeft += past();
}

function keyEdge(root: HTMLElement, left: number): number {
  const key = stripKey(root);
  if (key === null) return left;
  const fade = Number.parseFloat(getComputedStyle(key, '::after').width);
  return key.getBoundingClientRect().right + (Number.isNaN(fade) ? 0 : fade);
}

/**
 * `GameMoveList` -- a game's record as numbered turns: each turn's number,
 * then every move in it behind the swatch of the seat that made it
 * (`1 ● e4 ◆ e5`), the move on the board marked (also `aria-current`). A
 * move is a button that shows its position. `turn` shows only the turn
 * holding the shown move, whole and centred, for a `MoveStrip` under a
 * phone's board (stepping moves it along); `table` gives every turn its
 * own line with the moves in columns, for the record beside a wide board
 * (one line that scrolls sideways over a phone's fixed board), and scrolls
 * the marked move into view, the latest while the game is live.
 *
 * @example
 * ```tsx
 * <GameMoveList
 *   layout="table"
 *   aria-label="Moves played"
 *   perTurn={2}
 *   current={3}
 *   moves={[{ ply: 1, label: 'e4', swatch: { mark: '○' }, accessibleName: 'Move 1, White: e4' }]}
 *   onSelect={seek}
 * />
 * ```
 */
export function GameMoveList(props: GameMoveListProps): JSX.Element {
  const empty = () =>
    props.layout === 'turn' && props.moves.length === 0
      ? props.emptyTurn
      : undefined;
  return (
    <Show when={empty()} fallback={<TurnList {...props} />}>
      {(turn) => (
        <div
          class={styles['empty']}
          {...dataAttrs({ component: 'GameMoveList', ...props.dataSet })}
        >
          <span class={styles['emptyLabel']}>{turn().label}</span>
          <span
            class={styles['emptyReserve']}
            aria-hidden="true"
            inert
            data-testid="game-move-list-empty-reserve"
          >
            <TurnList
              {...props}
              moves={turn().sample.map((move) => ({
                ...move,
                testId: undefined,
              }))}
              current={turn().sample.at(-1)?.ply ?? 0}
              onSelect={() => undefined}
              dataSet={undefined}
            />
          </span>
        </div>
      )}
    </Show>
  );
}

function TableHeading(props: GameMoveListProps): JSX.Element {
  return (
    <Show when={props.layout === 'table' && props.heading}>
      {(heading) => (
        <span
          class={`${styles['heading']} text textCaption`}
          aria-hidden="true"
        >
          <Show when={props.stripKey} fallback={heading()}>
            {(key) => (
              <>
                <span class={styles['tableWord']}>{heading()}</span>
                <span class={styles['stripWord']}>{key()}</span>
              </>
            )}
          </Show>
        </span>
      )}
    </Show>
  );
}

function TurnItem(props: GameMoveListProps & { turn: Turn }): JSX.Element {
  return (
    <li class={styles['turn']}>
      <span class={`${styles['number']} text textCaption`} aria-hidden="true">
        <Show
          when={props.layout === 'turn' && props.turnLabel}
          fallback={props.turn.number}
        >
          {(label) => <>{label()(props.turn.number)}</>}
        </Show>
      </span>
      <Show when={props.layout === 'turn' && props.heading}>
        {(heading) => (
          <span
            class={`${styles['heading']} text textCaption`}
            aria-hidden="true"
          >
            {heading()}
          </span>
        )}
      </Show>
      <For keyed={false} each={props.turn.moves}>
        {(move) => (
          <MoveButton
            move={move()}
            layout={props.layout}
            perTurn={props.perTurn}
            current={props.current === move().ply}
            onSelect={(ply) => props.onSelect(ply)}
          />
        )}
      </For>
      <Show
        when={
          props.layout === 'turn' && props.wrap === true && props.ended !== true
        }
      >
        <TurnReserve
          moves={props.turn.moves}
          perTurn={props.perTurn}
          layout={props.layout}
        />
      </Show>
    </li>
  );
}

function TurnList(props: GameMoveListProps): JSX.Element {
  const turns = createMemo(() => {
    const all = turnsOf(props.moves, props.perTurn);
    if (props.layout === 'table') return all;
    const shown = turnOf(props.current, props.perTurn);
    return all.filter((turn) => turn.number === shown);
  });
  let root: HTMLDivElement | undefined;
  const keepMarkedInView = (layout: GameMoveListProps['layout']): void => {
    if (layout !== 'table' || root === undefined) return;
    forgetMadeRoom(root);
    scrollMarkedIntoView(root);
    alignPastKey(root);
    hideCutByKey(root);
    markMoreAfter(root);
  };
  createEffect(
    () => [props.layout, props.current, turns()] as const,
    ([layout]) => keepMarkedInView(layout)
  );
  onSettled(() =>
    root === undefined
      ? undefined
      : observeElementResize(root, () => keepMarkedInView(props.layout))
  );
  const columns = (): number => Math.max(1, props.perTurn);
  return (
    <div
      ref={root}
      class={styles['list']}
      onScroll={() => {
        if (props.layout !== 'table' || root === undefined) return;
        hideCutByKey(root);
        markMoreAfter(root);
      }}
      data-layout={props.layout}
      data-many-seats={String(columns() > 2)}
      data-one-a-row={String(columns() === 1)}
      data-wrap={String(props.layout === 'turn' && props.wrap === true)}
      style={{ '--move-columns': String(columns()) }}
      {...dataAttrs({ component: 'GameMoveList', ...props.dataSet })}
    >
      {props.leading}
      <TableHeading {...props} />
      <ol class={styles['turns']} aria-label={props['aria-label']}>
        <For keyed={false} each={turns()}>
          {(turn) => <TurnItem {...props} turn={turn()} />}
        </For>
      </ol>
    </div>
  );
}

function TurnReserve(props: {
  moves: readonly GameMoveListEntry[];
  perTurn: number;
  layout: 'turn' | 'table';
}): JSX.Element {
  const last = (): GameMoveListEntry | undefined => props.moves.at(-1);
  const missing = (): number[] =>
    Array.from(
      { length: Math.max(0, props.perTurn - props.moves.length) },
      (_, n) => n
    );
  return (
    <Show when={last()}>
      {(move) => (
        <For each={missing()}>
          {() => (
            <span
              class={styles['reserve']}
              aria-hidden="true"
              inert
              data-testid="game-move-list-reserve"
            >
              <MoveButton
                move={{ ...move(), testId: undefined }}
                layout={props.layout}
                perTurn={props.perTurn}
                current={false}
                onSelect={() => undefined}
              />
            </span>
          )}
        </For>
      )}
    </Show>
  );
}
