import { type Accessor, createEffect, createSignal } from 'solid-js';
import { createFrameResizeObserver } from '../observe-element-resize';

/** Below this a whole board is too small to read; the stage scrolls instead. */
const SMALLEST_WHOLE_BOARD = 160;

/**
 * The widest a whole board may be so that everything drawn with it (its
 * key above, Fire, the switch under it) fits the room its stage holds:
 * the board as drawn, less what the content overflows the room by, or
 * plus what the room has spare. Pixels round on the safe side: the
 * overflow up, the room down, the board down.
 */
export function wholeBoardFit(measured: {
  /** The whole board's drawn width. */
  boardWidth: number;
  /** The stage's board content as drawn, the board included. */
  contentHeight: number;
  /** The height the stage holds for its board content. */
  roomHeight: number;
}): number | undefined {
  if (measured.boardWidth <= 0 || measured.roomHeight <= 0) return undefined;
  const overflow =
    Math.ceil(measured.contentHeight) - Math.floor(measured.roomHeight);
  return Math.max(
    SMALLEST_WHOLE_BOARD,
    Math.floor(measured.boardWidth) - overflow
  );
}

/** The stage parts a whole board is fitted inside, when its room is fixed. */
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

/**
 * A whole board sized from the room its game stage actually holds for the
 * board (a fixed session's stage), measured rather than guessed from the
 * window: a stage of any height keeps the board's key, Fire and switch in
 * view. Outside a fixed stage, or before the first measure, `undefined`:
 * the board keeps its window-based size.
 */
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
        // The room and everything drawn in it resize the board's fit.
        for (const target of [room.region, room.content])
          if (!watched.has(target)) {
            watched.add(target);
            observer?.observe(target);
          }
        const width = whole.getBoundingClientRect().width;
        // A panel behind the switch draws nothing: keep its last fit.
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
        });
        // Growing a pixel never starts another pass; shrinking always fits.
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
