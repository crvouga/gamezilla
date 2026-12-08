import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  createIdleSwipeState,
  moveSwipe,
  type SwipeDismissConfig,
  type SwipeDismissDirection,
  type SwipeDismissState,
  shouldDismissSwipe,
  startSwipe,
  swipeDirectionFromDelta,
  swipeItemOpacity,
  swipeProgress,
  swipeTransformCss,
} from '@pkgs/ui-root-shared-ts/swipe-dismiss';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  type Setter,
} from 'solid-js';
import {
  canEngageSwipeAtTarget,
  capturePointerSafely,
  isSwipeIgnoredTarget,
  isWithinEdgeZone,
  measureSwipeSpan,
  releasePointerSafely,
  type SwipeEdgeZone,
  suppressNextClick,
} from './swipe-dismiss-dom';

const SETTLE_DURATION_MS = 180;

type TimersApi = ReturnType<typeof useTimers>;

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

function createActiveDrag(): ActiveDrag {
  return {
    pointerId: null,
    startTarget: null,
    state: createIdleSwipeState(),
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
  rt.signals.setSettling(withSettle);
  rt.options.onProgress?.(0, withSettle);
  if (!withSettle) return;
  const id = rt.timers.setTimeout(() => {
    rt.drag.stopSettleTimer = null;
    rt.signals.setSettling(false);
    rt.options.onProgress?.(0, false);
  }, SETTLE_DURATION_MS);
  rt.drag.stopSettleTimer = () => rt.timers.clearTimeout(id);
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
  drag.state = createIdleSwipeState();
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
    rt.drag.state = createIdleSwipeState();
  };
}

export function useSwipeDismiss(
  options: SwipeDismissOptions
): SwipeDismissHandle {
  const timers = useTimers();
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
