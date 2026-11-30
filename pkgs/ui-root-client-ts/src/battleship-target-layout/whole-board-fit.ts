import { type Accessor, createEffect, createSignal } from 'solid-js';
import { createFrameResizeObserver } from '../observe-element-resize';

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
        for (const target of [room.region, room.content])
          if (!watched.has(target)) {
            watched.add(target);
            observer?.observe(target);
          }
        const width = whole.getBoundingClientRect().width;
        if (width <= 0) return;
        const next = wholeBoardFit({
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
            cellWidth:
              whole.querySelector('[data-cell]')?.getBoundingClientRect()
                .width ?? 0,
          }),
        });
        setFit((last) =>
          last !== undefined &&
          next !== undefined &&
          next >= last &&
          next - last <= 1
            ? last
            : next
        );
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
