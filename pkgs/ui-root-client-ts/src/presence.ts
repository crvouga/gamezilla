import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import {
  moveSwipe,
  type SwipeDismissConfig,
  type SwipeDismissDirection,
  type SwipeDismissState,
  shouldDismissSwipe,
  startSwipe,
  swipeAxis,
  swipeDirectionFromDelta,
  swipeItemOpacity,
  swipeProgress,
  swipeTransformCss,
} from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  type Setter,
} from 'solid-js';
import type { UiCue } from './theme-context/index';
import { useUiCue } from './theme-context/index';

export type PresenceCues = {
  readonly open?: UiCue | undefined;
  readonly close?: UiCue | undefined;
};

export type Presence = {
  readonly mounted: Accessor<boolean>;
  readonly ending: Accessor<boolean>;
  readonly ref: (el: HTMLElement) => void;
};

function finiteAnimations(el: HTMLElement | undefined): Animation[] {
  if (el === undefined || !el.isConnected) return [];
  if (typeof el.getAnimations !== 'function') return [];
  return el.getAnimations({ subtree: true }).filter((animation) => {
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === 'number' && Number.isFinite(end) && end > 0;
  });
}

export function createPresence(
  visible: Accessor<boolean>,
  cues?: PresenceCues
): Presence {
  const cue = useUiCue();
  let el: HTMLElement | undefined;
  let generation = 0;
  const [mounted, setMounted] = createSignal<boolean>((prev) =>
    visible() ? true : (prev ?? false)
  );
  const ending = (): boolean => mounted() && !visible();
  createEffect(
    () => ending(),
    (leaving) => {
      generation += 1;
      if (!leaving) return;
      const token = generation;
      const running = finiteAnimations(el);
      if (running.length === 0) {
        setMounted(false);
        return;
      }
      void Promise.allSettled(running.map((a) => a.finished)).then(() => {
        if (token === generation) setMounted(false);
      });
    }
  );
  createEffect(visible, (now, was) => {
    if (now === was) return;
    const named = now
      ? cues?.open
      : was === undefined
        ? undefined
        : cues?.close;
    if (named !== undefined) cue(named);
  });
  return {
    mounted,
    ending,
    ref: (node) => {
      el = node;
    },
  };
}

export function endingStyleAttr(ending: boolean): '' | undefined {
  return ending ? '' : undefined;
}

const MAX_ANCESTOR_DEPTH = 32;
const SETTLE_DURATION_MS = 180;
const IGNORED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="slider"], [data-swipe-ignore]';

type TimersApi = ReturnType<typeof useOptionalTimers>;

export type SwipeEdgeZone = {
  readonly edge: 'left' | 'right';
  readonly sizePx: number;
};

export type SwipeDismissOptions = {
  readonly directions: () => readonly SwipeDismissDirection[];
  readonly enabled?: (() => boolean) | undefined;
  readonly onDismiss: () => void;
  readonly edgeZone?: SwipeEdgeZone | undefined;
  readonly fadeElement?: boolean | undefined;
  readonly onProgress?:
    | ((progress: number, settling: boolean) => void)
    | undefined;
  readonly config?: Omit<SwipeDismissConfig, 'directions'> | undefined;
};

export type SwipeDismissAttrs = {
  readonly 'data-swiping'?: '' | undefined;
  readonly 'data-swipe-settling'?: '' | undefined;
};

export type SwipeDismissHandle = {
  readonly ref: (element: HTMLElement | undefined) => void;
  readonly surfaceRef: (element: HTMLElement | undefined) => void;
  readonly swiping: Accessor<boolean>;
  readonly settling: Accessor<boolean>;
  readonly progress: Accessor<number>;
  readonly style: Accessor<JSX.CSSProperties>;
  readonly attrs: Accessor<SwipeDismissAttrs>;
};

type SwipeSignals = {
  readonly surface: Accessor<HTMLElement | undefined>;
  readonly setSwiping: Setter<boolean>;
  readonly setSettling: Setter<boolean>;
  readonly setTransform: Setter<string | undefined>;
  readonly setProgress: Setter<number>;
};

type ActiveDrag = {
  pointerId: number | null;
  startTarget: EventTarget | null;
  state: SwipeDismissState;
  stopDocListeners: (() => void) | null;
  stopClickSuppress: (() => void) | null;
  stopSettleTimer: (() => void) | null;
};

type SwipeRuntime = {
  readonly drag: ActiveDrag;
  readonly signals: SwipeSignals;
  readonly options: SwipeDismissOptions;
  readonly timers: TimersApi;
};

function capturePointerSafely(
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

function releasePointerSafely(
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

function isSwipeIgnoredTarget(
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

function isWithinEdgeZone(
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
  return direction === 'down' || direction === 'up'
    ? blocksVerticalSwipe(el, direction)
    : blocksHorizontalSwipe(el, direction);
}

function canEngageSwipeAtTarget(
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

function measureSwipeSpan(
  element: HTMLElement | undefined,
  direction: SwipeDismissDirection
): number {
  if (element === undefined) return 0;
  const rect = element.getBoundingClientRect();
  return swipeAxis(direction) === 'y' ? rect.height : rect.width;
}

function suppressNextClick(doc: Document, timers: TimersApi): () => void {
  let stopTimer: (() => void) | null = null;
  let active = true;
  const blockClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    active = false;
    stopTimer?.();
    stopTimer = null;
  };
  doc.addEventListener('click', blockClick, { capture: true, once: true });
  const finish = (): void => {
    if (!active) return;
    active = false;
    stopTimer = null;
    doc.removeEventListener('click', blockClick, true);
  };
  if (timers !== undefined) {
    const id = timers.setTimeout(finish, 0);
    stopTimer = () => timers.clearTimeout(id);
  } else queueMicrotask(finish);
  return () => {
    active = false;
    doc.removeEventListener('click', blockClick, true);
    stopTimer?.();
    stopTimer = null;
  };
}

function createActiveDrag(): ActiveDrag {
  return {
    pointerId: null,
    startTarget: null,
    state: { phase: 'idle' },
    stopDocListeners: null,
    stopClickSuppress: null,
    stopSettleTimer: null,
  };
}

function buildConfig(options: SwipeDismissOptions): SwipeDismissConfig {
  return { ...options.config, directions: options.directions() };
}

function clearSettleTimer(drag: ActiveDrag): void {
  drag.stopSettleTimer?.();
  drag.stopSettleTimer = null;
}

function detachDocListeners(drag: ActiveDrag): void {
  drag.stopDocListeners?.();
  drag.stopDocListeners = null;
}

function resetVisuals(rt: SwipeRuntime, withSettle: boolean): void {
  clearSettleTimer(rt.drag);
  rt.signals.setSwiping(false);
  rt.signals.setTransform(undefined);
  rt.signals.setProgress(0);
  const timers = rt.timers;
  const settle = withSettle && timers !== undefined;
  rt.signals.setSettling(settle);
  rt.options.onProgress?.(0, settle);
  if (!withSettle || timers === undefined) return;
  const id = timers.setTimeout(() => {
    rt.drag.stopSettleTimer = null;
    rt.signals.setSettling(false);
    rt.options.onProgress?.(0, false);
  }, SETTLE_DURATION_MS);
  rt.drag.stopSettleTimer = () => timers.clearTimeout(id);
}

function finishDrag(
  rt: SwipeRuntime,
  hostEl: HTMLElement,
  commit: boolean
): void {
  const { drag, options, timers } = rt;
  const pointerId = drag.pointerId;
  const prev = drag.state;
  drag.pointerId = null;
  drag.startTarget = null;
  drag.state = { phase: 'idle' };
  detachDocListeners(drag);
  if (pointerId !== null) releasePointerSafely(hostEl, pointerId);
  if (prev.phase !== 'dragging') return;
  drag.stopClickSuppress?.();
  drag.stopClickSuppress = suppressNextClick(hostEl.ownerDocument, timers);
  if (commit && shouldDismissSwipe(prev, buildConfig(options))) {
    resetVisuals(rt, false);
    options.onDismiss();
    return;
  }
  resetVisuals(rt, prev.offset > 0);
}

function applyPointerMove(
  rt: SwipeRuntime,
  hostEl: HTMLElement,
  event: PointerEvent
): void {
  const { drag, signals, options } = rt;
  if (drag.pointerId !== event.pointerId) return;
  const prevPhase = drag.state.phase;
  const targetSurface = signals.surface() ?? hostEl;
  const next = moveSwipe(
    drag.state,
    { x: event.clientX, y: event.clientY, timeMs: event.timeStamp },
    buildConfig(options),
    {
      spanPx: (dir) => measureSwipeSpan(targetSurface, dir),
      canEngage: (dir) => canEngageSwipeAtTarget(drag.startTarget, hostEl, dir),
    }
  );
  drag.state = next;
  if (next.phase !== 'dragging') return;
  if (prevPhase !== 'dragging') capturePointerSafely(hostEl, event.pointerId);
  const nextProgress = swipeProgress(
    next.offset,
    next.spanPx,
    options.config?.fallbackSpanPx
  );
  signals.setSwiping(true);
  signals.setSettling(false);
  signals.setTransform(swipeTransformCss(next.direction, next.offset));
  signals.setProgress(nextProgress);
  options.onProgress?.(nextProgress, false);
}

function attachDocListeners(rt: SwipeRuntime, hostEl: HTMLElement): void {
  const doc = hostEl.ownerDocument;
  const onMove = (event: PointerEvent): void =>
    applyPointerMove(rt, hostEl, event);
  const onUp = (event: PointerEvent): void => {
    if (rt.drag.pointerId === event.pointerId) finishDrag(rt, hostEl, true);
  };
  const onCancel = (event: PointerEvent): void => {
    if (rt.drag.pointerId === event.pointerId) finishDrag(rt, hostEl, false);
  };
  doc.addEventListener('pointermove', onMove);
  doc.addEventListener('pointerup', onUp);
  doc.addEventListener('pointercancel', onCancel);
  rt.drag.stopDocListeners = () => {
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onCancel);
  };
}

function canStartSwipe(
  drag: ActiveDrag,
  options: SwipeDismissOptions,
  hostEl: HTMLElement,
  event: PointerEvent
): boolean {
  if (options.enabled?.() === false) return false;
  if (options.directions().length === 0) return false;
  if (drag.pointerId !== null) return false;
  if (event.pointerType === 'mouse' && event.button !== 0) return false;
  if (!isWithinEdgeZone(hostEl, event.clientX, options.edgeZone)) return false;
  return !isSwipeIgnoredTarget(event.target, hostEl);
}

function touchShouldBlockScroll(
  rt: SwipeRuntime,
  touch: Touch,
  hostEl: HTMLElement
): boolean {
  const { state } = rt.drag;
  if (state.phase === 'dragging') return true;
  if (state.phase !== 'pending') return false;
  const direction = swipeDirectionFromDelta(
    touch.clientX - state.start.x,
    touch.clientY - state.start.y,
    rt.options.config?.slopPx
  );
  if (direction === null || !rt.options.directions().includes(direction))
    return false;
  return canEngageSwipeAtTarget(rt.drag.startTarget, hostEl, direction);
}

function bindSwipeHost(rt: SwipeRuntime, hostEl: HTMLElement): () => void {
  const onDown = (event: PointerEvent): void => {
    if (!canStartSwipe(rt.drag, rt.options, hostEl, event)) return;
    clearSettleTimer(rt.drag);
    rt.signals.setSettling(false);
    rt.drag.pointerId = event.pointerId;
    rt.drag.startTarget = event.target;
    rt.drag.state = startSwipe({
      x: event.clientX,
      y: event.clientY,
      timeMs: event.timeStamp,
    });
    attachDocListeners(rt, hostEl);
  };
  const onTouchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (touch !== undefined && touchShouldBlockScroll(rt, touch, hostEl))
      event.preventDefault();
  };
  hostEl.addEventListener('pointerdown', onDown);
  hostEl.addEventListener('touchmove', onTouchMove, { passive: false });
  return () => {
    hostEl.removeEventListener('pointerdown', onDown);
    hostEl.removeEventListener('touchmove', onTouchMove);
    detachDocListeners(rt.drag);
    clearSettleTimer(rt.drag);
    rt.drag.stopClickSuppress?.();
    rt.drag.stopClickSuppress = null;
    rt.drag.pointerId = null;
    rt.drag.startTarget = null;
    rt.drag.state = { phase: 'idle' };
  };
}

export function useSwipeDismiss(
  options: SwipeDismissOptions
): SwipeDismissHandle {
  const timers = useOptionalTimers();
  const [host, setHost] = createSignal<HTMLElement | undefined>();
  const [surface, setSurface] = createSignal<HTMLElement | undefined>();
  const [swiping, setSwiping] = createSignal(false);
  const [settling, setSettling] = createSignal(false);
  const [transform, setTransform] = createSignal<string | undefined>();
  const [progress, setProgress] = createSignal(0);
  const rt: SwipeRuntime = {
    drag: createActiveDrag(),
    signals: { surface, setSwiping, setSettling, setTransform, setProgress },
    options,
    timers,
  };

  createEffect(host, (hostEl) =>
    hostEl === undefined ? undefined : bindSwipeHost(rt, hostEl)
  );

  onCleanup(() => {
    detachDocListeners(rt.drag);
    clearSettleTimer(rt.drag);
    rt.drag.stopClickSuppress?.();
  });

  const style = (): JSX.CSSProperties => {
    const cssTransform = transform();
    if (cssTransform === undefined) return {};
    return options.fadeElement === true
      ? {
          transform: cssTransform,
          opacity: String(swipeItemOpacity(progress())),
        }
      : { transform: cssTransform };
  };

  const attrs = (): SwipeDismissAttrs => ({
    'data-swiping': swiping() ? '' : undefined,
    'data-swipe-settling': settling() ? '' : undefined,
  });

  return {
    ref: setHost,
    surfaceRef: setSurface,
    swiping,
    settling,
    progress,
    style,
    attrs,
  };
}
