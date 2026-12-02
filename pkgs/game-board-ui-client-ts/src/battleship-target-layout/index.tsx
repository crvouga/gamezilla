import { createFrameResizeObserver } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import {
  type Accessor,
  createEffect,
  createSignal,
  createUniqueId,
  For,
  Show,
} from 'solid-js';
import styles from './battleship-target-layout.module.css';

/** Visible spatial regions over a square ocean; only the enlarged cells commit input. */
export function BattleshipRegionOverview(props: {
  overview: JSX.Element;
  region: number;
  regions: readonly string[];
  /** Public outcomes in each region, available without opening its detail grid. */
  descriptions?: readonly string[];
  onRegion: (region: number) => void;
  testId: string;
  label: string;
  placement?: boolean;
  disabled?: boolean;
}): JSX.Element {
  const descriptionId = createUniqueId();
  return (
    <div
      data-placement={String(props.placement === true)}
      role="group"
      aria-label={props.label}
      class={styles['navigator']}
      {...dataAttrs({ component: 'BattleshipRegionOverview' })}
    >
      <div class={styles['map']}>
        <div class={styles['overview']} inert>
          {props.overview}
        </div>
        <div class={styles['regions']} data-testid={`${props.testId}-region`}>
          <For each={props.regions}>
            {(label, index) => (
              <SdkButton
                type="button"
                class={styles['region']}
                aria-label={label}
                aria-describedby={
                  props.descriptions?.[index()]
                    ? `${descriptionId}-${index()}`
                    : undefined
                }
                title={label}
                aria-pressed={ariaBoolean(props.region === index())}
                disabled={props.disabled === true}
                data-testid={`${props.testId}-area-${index()}`}
                onClick={() => props.onRegion(index())}
              >
                <span class={styles['regionName']}>{label}</span>
                <span
                  id={`${descriptionId}-${index()}`}
                  class={styles['regionName']}
                >
                  {props.descriptions?.[index()]}
                </span>
              </SdkButton>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

/**
 * Square spatial context stays beside the working area when its column has
 * room. The optional header spans the whole layout directly above the map:
 * its instruction first, then anything that reads the map (its key).
 */
export function BattleshipTargetLayout(props: {
  header?: JSX.Element;
  overview: JSX.Element;
  working: JSX.Element;
  controls: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={styles['layout']}
      {...dataAttrs({ component: 'BattleshipTargetLayout' })}
    >
      <Show when={props.header}>
        <div class={styles['header']}>{props.header}</div>
      </Show>
      {props.overview}
      <div class={styles['workspace']}>
        <div class={styles['working']}>{props.working}</div>
        <div class={styles['controls']}>{props.controls}</div>
      </div>
    </div>
  );
}

/**
 * One row over a whole board: its instruction first, then whatever reads
 * the board (its key), wrapping under it where the row is narrow.
 */
export function BattleshipTargetHeader(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={styles['header']}
      {...dataAttrs({ component: 'BattleshipTargetHeader' })}
    >
      {props.children}
    </div>
  );
}

/**
 * A whole 10×10 board no taller than its game stage leaves room for: its
 * key above, Fire, the switch and the person's own seat below. A fixed
 * stage's room is measured; anywhere else the window's height bounds it.
 */
export function BattleshipWholeBoard(props: {
  children: JSX.Element;
  /** A finished game also leaves room for its result above the boards. */
  finished?: boolean | undefined;
}): JSX.Element {
  const [board, setBoard] = createSignal<HTMLDivElement>();
  const fit = createWholeBoardFit(board);
  return (
    <div
      ref={setBoard}
      class={styles['whole']}
      data-finished={String(props.finished === true)}
      style={{
        '--whole-board-fit': fit() === undefined ? undefined : `${fit()}px`,
      }}
      {...dataAttrs({ component: 'BattleshipWholeBoard' })}
    >
      {props.children}
    </div>
  );
}

const SMALLEST_WHOLE_BOARD = 160;

const COLUMNS = 10;

const SMALLEST_CELL = 32;

export function smallestWholeBoard(measured: {
  boardWidth: number;
  cellWidth: number;
}): number {
  if (measured.cellWidth <= 0) return SMALLEST_WHOLE_BOARD;
  const edges = measured.boardWidth - COLUMNS * measured.cellWidth;
  return Math.max(
    SMALLEST_WHOLE_BOARD,
    Math.ceil(edges + COLUMNS * SMALLEST_CELL) + 1
  );
}

export function wholeBoardFit(measured: {
  boardWidth: number;
  contentHeight: number;
  roomHeight: number;
  smallest?: number | undefined;
}): number | undefined {
  if (measured.boardWidth <= 0 || measured.roomHeight <= 0) return undefined;
  const overflow =
    Math.ceil(measured.contentHeight) - Math.floor(measured.roomHeight);
  return Math.max(
    measured.smallest ?? SMALLEST_WHOLE_BOARD,
    Math.floor(measured.boardWidth) - overflow
  );
}

function stageRoom(
  board: HTMLElement,
  view: Window
): { region: HTMLElement; content: HTMLElement } | undefined {
  const stage = board.closest<HTMLElement>('[data-game-board-stage]');
  const region = board.closest<HTMLElement>('[data-game-board]');
  const content = board.closest<HTMLElement>('[data-game-board-content]');
  const cell = stage?.parentElement;
  if (!cell || !region || !content) return undefined;
  const fixed = view
    .getComputedStyle(cell)
    .getPropertyValue('--game-stage-room');
  return fixed.trim() === '1' ? { region, content } : undefined;
}

type WholeBoardRoom = { region: HTMLElement; content: HTMLElement };

function watchRoomTargets(
  room: WholeBoardRoom,
  observe: (target: Element) => void,
  watched: Set<Element>
): void {
  for (const target of [room.region, room.content]) {
    if (watched.has(target)) continue;
    watched.add(target);
    observe(target);
  }
}

function cellWidthOf(whole: HTMLElement): number {
  return whole.querySelector('[data-cell]')?.getBoundingClientRect().width ?? 0;
}

function fitInput(
  whole: HTMLElement,
  room: WholeBoardRoom,
  width: number
): Parameters<typeof wholeBoardFit>[0] {
  return {
    boardWidth: width,
    contentHeight: Math.max(
      room.content.getBoundingClientRect().height,
      room.content.scrollHeight
    ),
    roomHeight: Math.min(
      room.region.clientHeight,
      room.region.getBoundingClientRect().height
    ),
    smallest: smallestWholeBoard({
      boardWidth: width,
      cellWidth: cellWidthOf(whole),
    }),
  };
}

function stabilizeFit(
  last: number | undefined,
  next: number | undefined
): number | undefined {
  const settled =
    last !== undefined &&
    next !== undefined &&
    next >= last &&
    next - last <= 1;
  return settled ? last : next;
}

export function createWholeBoardFit(
  board: Accessor<HTMLElement | undefined>
): Accessor<number | undefined> {
  const [fit, setFit] = createSignal<number>();
  createEffect(
    () => board(),
    (whole) => {
      const view = whole?.ownerDocument.defaultView;
      if (!whole || !view) return undefined;
      const observer = createFrameResizeObserver(view, () => read());
      observer?.observe(whole);
      const watched = new Set<Element>();
      const read = () => {
        const room = stageRoom(whole, view);
        if (room === undefined) {
          setFit(undefined);
          return;
        }
        watchRoomTargets(room, (target) => observer?.observe(target), watched);
        const width = whole.getBoundingClientRect().width;
        if (width <= 0) return;
        const next = wholeBoardFit(fitInput(whole, room, width));
        setFit((last) => stabilizeFit(last, next));
      };
      read();
      view.addEventListener('resize', read);
      return () => {
        observer?.disconnect();
        view.removeEventListener('resize', read);
      };
    }
  );
  return fit;
}
