import type { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type SwipeDismissDirection,
  swipeAxis,
} from '@pkgs/ui-root-shared-ts/swipe-dismiss';

const MAX_ANCESTOR_DEPTH = 32;
const IGNORED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="slider"], [data-swipe-ignore]';

export type SwipeEdgeZone = {
  readonly edge: 'left' | 'right';
  readonly sizePx: number;
};

export function capturePointerSafely(
  element: HTMLElement,
  pointerId: number
): boolean {
  if (typeof element.setPointerCapture !== 'function') return false;
  try {
    element.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function releasePointerSafely(
  element: HTMLElement,
  pointerId: number
): boolean {
  if (typeof element.releasePointerCapture !== 'function') return false;
  try {
    element.releasePointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function isSwipeIgnoredTarget(
  target: EventTarget | null,
  host: HTMLElement
): boolean {
  let node: Element | null = target instanceof Element ? target : null;
  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && node !== null; depth += 1) {
    if (node.matches(IGNORED_SELECTOR)) return true;
    if (node === host) return false;
    node = node.parentElement;
  }
  return false;
}

export function isWithinEdgeZone(
  host: HTMLElement,
  clientX: number,
  zone: SwipeEdgeZone | undefined
): boolean {
  if (zone === undefined) return true;
  const rect = host.getBoundingClientRect();
  if (zone.edge === 'left') return clientX - rect.left <= zone.sizePx;
  const rightEdge = rect.width > 0 ? rect.right : clientX + zone.sizePx + 1;
  return rightEdge - clientX <= zone.sizePx;
}

function isScrollableStyle(overflow: string): boolean {
  return overflow !== 'hidden' && overflow !== 'clip';
}

function blocksVerticalSwipe(
  el: HTMLElement,
  direction: 'up' | 'down'
): boolean {
  if (el.scrollHeight <= el.clientHeight) return false;
  const view = el.ownerDocument.defaultView;
  const overflowY = view ? view.getComputedStyle(el).overflowY : '';
  if (!isScrollableStyle(overflowY)) return false;
  if (direction === 'down') return el.scrollTop > 0;
  return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
}

function blocksHorizontalSwipe(
  el: HTMLElement,
  direction: 'left' | 'right'
): boolean {
  if (el.scrollWidth <= el.clientWidth) return false;
  const view = el.ownerDocument.defaultView;
  const overflowX = view ? view.getComputedStyle(el).overflowX : '';
  if (!isScrollableStyle(overflowX)) return false;
  if (direction === 'right') return el.scrollLeft > 0;
  return el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

function elementBlocksSwipe(
  el: HTMLElement,
  direction: SwipeDismissDirection
): boolean {
  if (direction === 'down' || direction === 'up')
    return blocksVerticalSwipe(el, direction);
  return blocksHorizontalSwipe(el, direction);
}

export function canEngageSwipeAtTarget(
  target: EventTarget | null,
  host: HTMLElement,
  direction: SwipeDismissDirection
): boolean {
  let node: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && node !== null; depth += 1) {
    if (elementBlocksSwipe(node, direction)) return false;
    if (node === host) return true;
    node = node.parentElement;
  }
  return true;
}

export function measureSwipeSpan(
  element: HTMLElement | undefined,
  direction: SwipeDismissDirection
): number {
  if (element === undefined) return 0;
  const rect = element.getBoundingClientRect();
  return swipeAxis(direction) === 'y' ? rect.height : rect.width;
}

export function suppressNextClick(
  doc: Document,
  timers: ReturnType<typeof useTimers>
): () => void {
  let stopTimer: (() => void) | null = null;
  const blockClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    stopTimer?.();
    stopTimer = null;
  };
  doc.addEventListener('click', blockClick, { capture: true, once: true });
  const id = timers.setTimeout(() => {
    stopTimer = null;
    doc.removeEventListener('click', blockClick, true);
  }, 0);
  stopTimer = () => timers.clearTimeout(id);
  return () => {
    doc.removeEventListener('click', blockClick, true);
    stopTimer?.();
    stopTimer = null;
  };
}
