import {
  type TileBoardDirection,
  tileBoardSwipe,
} from '@pkgs/game-board-ui-client-ts/tile-board';
import { createEffect, onCleanup } from 'solid-js';

type Play = {
  puzzle: () => object;
  revision?: () => number;
  columns: () => number;
  rows: () => number;
  step: (direction: TileBoardDirection) => void;
  tap: (index: number) => void;
};

type Contact = { id: number; x: number; y: number; dragged: boolean };

function tapSquare(board: HTMLElement, play: Play, event: PointerEvent) {
  const box = board.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  if (x >= 0 && x < 1 && y >= 0 && y < 1)
    play.tap(
      Math.floor(y * play.rows()) * play.columns() +
        Math.floor(x * play.columns())
    );
}

function bindInput(board: HTMLElement, play: Play) {
  const pointers = new Set<number>();
  let contact: Contact | undefined;
  function abandon() {
    contact = undefined;
    delete board.dataset['swipe'];
  }
  function reset() {
    abandon();
    pointers.clear();
  }
  function register(event: PointerEvent) {
    pointers.add(event.pointerId);
    if (pointers.size > 1) abandon();
  }
  function unregister(event: PointerEvent) {
    pointers.delete(event.pointerId);
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 || pointers.size > 1) return;
    contact = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragged: false,
    };
    board.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    if (!contact || contact.id !== event.pointerId) return;
    const dx = event.clientX - contact.x;
    const dy = event.clientY - contact.y;
    contact.dragged ||= Math.hypot(dx, dy) >= 8;
    const direction = tileBoardSwipe(dx, dy);
    if (!direction) delete board.dataset['swipe'];
    else if (direction !== board.dataset['swipe'])
      board.dataset['swipe'] = direction;
  }
  function release(event: PointerEvent) {
    const start = contact;
    if (!start || start.id !== event.pointerId) return;
    abandon();
    if (board.hasPointerCapture(event.pointerId))
      board.releasePointerCapture(event.pointerId);
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const direction = tileBoardSwipe(dx, dy);
    if (direction) return play.step(direction);
    if (start.dragged || Math.hypot(dx, dy) >= 8) return;
    tapSquare(board, play, event);
  }
  function cancel(event: PointerEvent) {
    if (contact?.id === event.pointerId) abandon();
  }
  return { register, unregister, down, move, release, cancel, reset, abandon };
}

export function useWarehouseGestures(play: Play) {
  let dispose: (() => void) | undefined;
  let input: ReturnType<typeof bindInput> | undefined;
  if (play.revision) createEffect(play.revision, () => input?.abandon());
  createEffect(play.puzzle, () => input?.abandon());
  createEffect(
    () => [play.columns(), play.rows()] as const,
    () => input?.abandon()
  );
  onCleanup(() => dispose?.());
  function bind(board: HTMLElement) {
    dispose?.();
    input = bindInput(board, play);
    const abort = new AbortController();
    const options = { signal: abort.signal };
    const capture = { ...options, capture: true };
    const doc = board.ownerDocument;
    doc.addEventListener('pointerdown', input.register, capture);
    doc.addEventListener('pointerup', input.unregister, capture);
    doc.addEventListener('pointercancel', input.unregister, capture);
    doc.addEventListener('visibilitychange', input.reset, options);
    doc.defaultView?.addEventListener('blur', input.reset, options);
    doc.defaultView?.addEventListener('resize', input.reset, options);
    board.addEventListener('pointerdown', input.down, options);
    board.addEventListener('pointermove', input.move, options);
    board.addEventListener('pointerup', input.release, options);
    board.addEventListener('pointercancel', input.cancel, options);
    board.addEventListener('lostpointercapture', input.cancel, options);
    board.addEventListener('contextmenu', input.abandon, options);
    dispose = () => abort.abort();
  }
  return { bind };
}
