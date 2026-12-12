import { indexFromSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import type { BoardBox } from '@pkgs/chess-board-root-shared-ts/board-box';
import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import type { ChessBoardModel } from './create-chess-board-model';

type Direction = Parameters<NonNullable<ChessBoardProps['onBrowse']>>[0];
type Review = {
  props: ChessBoardProps;
  model: ChessBoardModel;
  turn: () => void;
};
export type ReviewInput = {
  preview: (host: HTMLElement, event: PointerEvent) => void;
  finish: (event: PointerEvent) => boolean;
};

function swipe(
  dx: number,
  dy: number,
  width: number
): Direction | 'flip' | undefined {
  const threshold = Math.max(32, width / 9);
  const x = Math.abs(dx),
    y = Math.abs(dy);
  if (y >= threshold && y > x * 1.5) return 'flip';
  if (x < threshold || x <= y * 1.5) return undefined;
  if (x > width * 0.65) return dx < 0 ? 'end' : 'start';
  return dx < 0 ? 'forward' : 'back';
}

function mayReview(model: ChessBoardModel, square: Square) {
  const state = model.interaction();
  if (state.pendingPromotion) return false;
  return (
    !state.interactive ||
    (state.selected === null &&
      model.game().position[indexFromSquare(square)] === null)
  );
}

export function beginReview(
  review: Review,
  square: Square,
  down: PointerEvent,
  box: BoardBox
): ReviewInput | undefined {
  const { props, model, turn } = review;
  if (!props.onBrowse || !mayReview(model, square)) return undefined;
  const x = down.clientX,
    y = down.clientY;
  const direction = (e: PointerEvent) =>
    swipe(e.clientX - x, e.clientY - y, box.size);
  const tap = (e: PointerEvent): Direction | undefined => {
    if (Math.hypot(e.clientX - x, e.clientY - y) >= 8) return undefined;
    if (!model.interaction().interactive)
      return x < box.left + box.size / 2 ? 'back' : 'forward';
    return square === props.lastMove?.from ? 'back' : undefined;
  };
  return {
    preview(host, e) {
      const next = direction(e);
      if (host.dataset['travel'] === next) return;
      if (next) host.dataset['travel'] = next;
      else delete host.dataset['travel'];
    },
    finish(e) {
      const action = direction(e) ?? tap(e);
      if (!action || !props.onBrowse) return false;
      if (action === 'flip') turn();
      else props.onBrowse(action);
      return true;
    },
  };
}
