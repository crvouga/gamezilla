import type { ElementHandle } from './element-handle';
import { createElementHandle } from './element-handle';

export type ScrollTarget = ElementHandle<'scroll'>;

export type ScrollEdge = 'start' | 'center' | 'end' | 'nearest';

export type ScrollIntoViewOptions = {
  readonly behavior?: 'smooth' | 'instant' | undefined;
  readonly block?: ScrollEdge | undefined;
  readonly inline?: ScrollEdge | undefined;
  readonly scope?: 'page' | 'scroller' | undefined;
};

type Axis = 'x' | 'y';

function nearestScroller(element: HTMLElement, axis: Axis): HTMLElement | null {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);
    const overflow = axis === 'x' ? style.overflowX : style.overflowY;
    const room =
      axis === 'x'
        ? at.scrollWidth > at.clientWidth
        : at.scrollHeight > at.clientHeight;
    if ((overflow === 'auto' || overflow === 'scroll') && room) return at;
  }
  return null;
}

function alignedOffset(
  element: HTMLElement,
  scroller: HTMLElement,
  axis: Axis,
  edge: ScrollEdge
): number | null {
  const item = element.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const x = axis === 'x';
  const current = x ? scroller.scrollLeft : scroller.scrollTop;
  const size = x ? scroller.clientWidth : scroller.clientHeight;
  const start = (x ? item.left - view.left : item.top - view.top) + current;
  const length = x ? item.width : item.height;
  if (edge === 'start') return start;
  if (edge === 'end') return start + length - size;
  if (edge === 'center') return start - (size - length) / 2;
  if (start < current) return start;
  if (start + length > current + size) return start + length - size;
  return null;
}

function revealInScroller(
  element: HTMLElement,
  options: ScrollIntoViewOptions | undefined
): void {
  const behavior = options?.behavior ?? 'smooth';
  for (const [axis, edge] of [
    ['x', options?.inline],
    ['y', options?.block],
  ] as const) {
    if (edge === undefined) continue;
    const scroller = nearestScroller(element, axis);
    if (scroller === null) continue;
    const offset = alignedOffset(element, scroller, axis, edge);
    if (offset === null) continue;
    const to = Math.max(0, offset);
    const host: { scrollTo?: HTMLElement['scrollTo'] } = scroller;
    if (host.scrollTo === undefined) {
      if (axis === 'x') scroller.scrollLeft = to;
      else scroller.scrollTop = to;
    } else
      scroller.scrollTo(
        axis === 'x' ? { left: to, behavior } : { top: to, behavior }
      );
  }
}

export type ScrollHandle = {
  readonly target: ScrollTarget;
  readonly scrollIntoView: (options?: ScrollIntoViewOptions) => boolean;
};

export function createScrollTarget(): ScrollHandle {
  const source = createElementHandle<'scroll'>();
  return {
    target: source.handle,
    scrollIntoView(options) {
      const element = source.current();
      if (element === undefined) return false;
      if (options?.scope === 'scroller') {
        revealInScroller(element, options);
        return true;
      }
      const host: { scrollIntoView?: HTMLElement['scrollIntoView'] } = element;
      if (host.scrollIntoView === undefined) return false;
      element.scrollIntoView({
        behavior: options?.behavior ?? 'smooth',
        block: options?.block ?? 'nearest',
        inline: options?.inline ?? 'nearest',
      });
      return true;
    },
  };
}
