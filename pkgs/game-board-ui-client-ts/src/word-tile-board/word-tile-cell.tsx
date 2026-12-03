import { createBoardArrival } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, createProjection, For, Show } from 'solid-js';
import type { WordTileBoardCell, WordTileBoardProps } from './index';
import styles from './word-tile-board.module.css';

function BoardCell(props: {
  board: WordTileBoardProps;
  cells: () => readonly WordTileBoardCell[];
  index: number;
  focusable: boolean;
  enlarged: boolean;
  onFocusIndex: (index: number) => void;
  onKey: (event: KeyboardEvent, index: number) => void;
}): JSX.Element {
  const cue = useUiCue();
  const cell = createMemo(() => props.cells()[props.index]);
  const arrived = createBoardArrival(
    () => cell()?.state === 'committed' || cell()?.state === 'recent'
  );
  return (
    <span class={styles['tile']}>
      <SdkButton
        type="button"
        class={styles['cell']}
        data-index={props.index}
        data-cell={cell()?.id}
        data-testid={`${props.board.testId}-cell-${cell()?.id ?? ''}`}
        data-arrived={arrived() || undefined}
        data-state={cell()?.state ?? 'empty'}
        data-square={cell()?.square ?? 'none'}
        aria-label={cell()?.label}
        aria-disabled={cell()?.enabled === true ? 'false' : 'true'}
        tabindex={props.focusable ? 0 : -1}
        onFocus={() => props.onFocusIndex(props.index)}
        onKeyDown={(event) => props.onKey(event, props.index)}
        onClick={() => {
          props.onFocusIndex(props.index);
          const id = cell()?.id;
          if (id === undefined || cell()?.enabled !== true) return;
          if (
            props.board.purpose !== 'locator' &&
            props.board.canActivate?.(id) !== false
          )
            cue(cell()?.state === 'tentative' ? 'cancel' : 'pick');
          props.board.onActivate?.(id);
        }}
      >
        <Show
          when={cell()?.letter}
          fallback={
            <span class={styles['square']} aria-hidden="true">
              <Show when={cell()?.square}>
                {(square) => <>{props.board.squareText(square())}</>}
              </Show>
            </span>
          }
        >
          <span
            data-blank={cell()?.points === 0 ? 'true' : undefined}
            class={styles['letter']}
            aria-hidden="true"
          >
            {cell()?.letter}
          </span>{' '}
          <span class={styles['points']} aria-hidden="true">
            {cell()?.points ?? ''}
          </span>
        </Show>
      </SdkButton>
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
    </span>
  );
}

/** Coordinate headers and cells share one row-major keyboard index. */
export function BoardRows(props: {
  board: WordTileBoardProps;
  enlarged: boolean;
  cells: () => readonly WordTileBoardCell[];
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
        <span class={styles['axis-corner']} aria-hidden="true" />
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
