import { t } from '@lingui/core/macro';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onSettled,
} from 'solid-js';
import type { CourtSide } from '../paddle-court-input';
import { type CourtGeometry, moved, suppressPointerClick } from './contact';
import styles from './paddle-court.module.css';

type Point = { x: number; y: number };
const center = { x: 0.5, y: 0.5 };
const fit = { scale: 1, x: 0, y: 0 };
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

function contacts(points: Map<number, Point>, rect: DOMRect) {
  const [a, b] = points.values();
  if (!a) return undefined;
  if (!b) return { ...a, distance: 0 };
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot((a.x - b.x) * rect.width, (a.y - b.y) * rect.height),
  };
}

type ChangeView = (from: Point, to: Point, factor: number) => void;

function pointAt(event: MouseEvent, box: DOMRect): Point {
  return {
    x: (event.clientX - box.left) / box.width,
    y: (event.clientY - box.top) / box.height,
  };
}

function wheelChange(
  event: WheelEvent,
  box: DOMRect,
  change: ChangeView
): void {
  const unit =
    event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
  const focus = pointAt(event, box);
  change(focus, focus, Math.exp((-event.deltaY * unit) / 300));
}

type Handlers = {
  down: (e: PointerEvent) => void;
  move: (e: PointerEvent) => void;
  end: (e: PointerEvent) => void;
  wheel: (e: WheelEvent) => void;
  key: (e: KeyboardEvent) => void;
  clear: () => void;
};
function listen(
  surface: () => HTMLDivElement | undefined,
  { down, move, end, wheel, key, clear }: Handlers
) {
  onSettled(() => {
    const element = surface();
    const listeners = new AbortController();
    const options = { signal: listeners.signal };

    element?.addEventListener('click', suppressPointerClick, {
      ...options,
      capture: true,
    });
    element?.addEventListener('keydown', key, options);
    element?.addEventListener('wheel', wheel, { ...options, passive: false });
    element?.addEventListener('pointerdown', down, options);
    element?.addEventListener('pointermove', move, options);
    element?.addEventListener('pointerup', end, options);
    element?.addEventListener('pointercancel', end, options);
    element?.addEventListener('lostpointercapture', end, options);
    window.addEventListener('blur', clear, options);
    document.addEventListener('visibilitychange', clear, options);
    return () => listeners.abort();
  });
}
function zoomWheel(
  surface: HTMLElement | undefined,
  change: ChangeView,
  event: WheelEvent
) {
  if (!surface || !event.deltaY || event.metaKey) return;
  event.preventDefault();
  wheelChange(event, surface.getBoundingClientRect(), change);
}

function origin(event: PointerEvent): Point & { side: CourtSide | undefined } {
  const target =
    event.target instanceof Element
      ? event.target
          .closest('[data-focus-side]')
          ?.getAttribute('data-focus-side')
      : undefined;
  return {
    x: event.clientX,
    y: event.clientY,
    side: target === 'first' || target === 'second' ? target : undefined,
  };
}
function useInspectionPointers(
  reset: () => void,
  change: ChangeView,
  tap: (point: Point, side: CourtSide | undefined) => void
) {
  let start: (Point & { side: CourtSide | undefined }) | undefined;
  const pointers = new Map<number, Point>();
  let surface: HTMLDivElement | undefined;
  function down(event: PointerEvent) {
    if (!surface || event.button !== 0 || pointers.size >= 2) return;
    start = pointers.size ? undefined : origin(event);
    event.preventDefault();
    pointers.set(
      event.pointerId,
      pointAt(event, surface.getBoundingClientRect())
    );
    surface.setPointerCapture(event.pointerId);
    surface.focus({ preventScroll: true });
  }
  function move(event: PointerEvent) {
    if (!surface || !pointers.has(event.pointerId)) return;
    if (start && !moved(start, event)) return;
    start = undefined;
    const box = surface.getBoundingClientRect();
    const before = contacts(pointers, box);
    pointers.set(event.pointerId, pointAt(event, box));
    const after = contacts(pointers, box);
    if (before && after)
      change(
        before,
        after,
        before.distance > 0 ? after.distance / before.distance : 1
      );
  }
  function end(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (surface && start && event.type === 'pointerup' && !moved(start, event))
      tap(pointAt(event, surface.getBoundingClientRect()), start.side);
    start = undefined;
  }
  const clear = () => {
    pointers.clear();
    start = undefined;
  };
  listen(() => surface, {
    down,
    move,
    end,
    wheel: (e) => zoomWheel(surface, change, e),
    clear,
    key: (event) => inspectKey(event, change, reset),
  });
  return {
    ref: (element: HTMLDivElement) => {
      surface = element;
    },
  };
}

function inspectKey(
  event: KeyboardEvent,
  change: ChangeView,
  toggle: () => void
) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const steps: Record<string, Point> = {
    ArrowUp: { x: 0, y: 0.15 },
    ArrowDown: { x: 0, y: -0.15 },
    ArrowLeft: { x: 0.15, y: 0 },
    ArrowRight: { x: -0.15, y: 0 },
  };
  const step = steps[event.key];
  if (step) change(center, { x: center.x + step.x, y: center.y + step.y }, 1);
  else if (event.key === '+' || event.key === '=') change(center, center, 1.5);
  else if (event.key === '-') change(center, center, 1 / 1.5);
  else if (event.key === 'Escape' || event.key === 'Home') toggle();
  else return;
  event.preventDefault();
}

function project(from: Point, to: Point, scale: number) {
  return {
    scale,
    x: clamp(to.x - from.x * scale, 1 - scale, 0),
    y: clamp(to.y - from.y * scale, 1 - scale, 0),
  };
}

function useCamera(props: CourtGeometry) {
  const [camera, setCamera] = createSignal(fit);
  const [follow, setFollow] = createSignal<CourtSide | undefined>(undefined);
  const cue = useUiCue();
  const view = createMemo(() => {
    const side = follow();
    if (!side) return camera();
    const p = props.paddles.find((p) => p.side === side);
    return p
      ? project({ x: p.x / props.width, y: p.y / props.height }, center, 2)
      : fit;
  });
  function change(from: Point, to: Point, factor: number) {
    const v = view();
    const scale = clamp(v.scale * factor, 1, 3);
    setCamera(
      project(
        { x: (from.x - v.x) / v.scale, y: (from.y - v.y) / v.scale },
        to,
        scale
      )
    );
    setFollow(undefined);
  }
  function reset() {
    setCamera(fit);
    setFollow(undefined);
  }
  function tap(point: Point, side?: CourtSide) {
    cue('tick');
    if (side && side !== follow()) setFollow(side);
    else if (view().scale > 1) reset();
    else change(point, point, 2);
  }
  return { view, follow, change, tap, reset };
}

function FocusTargets(
  props: CourtGeometry & {
    follow: CourtSide | undefined;
    tap: (point: Point, side: CourtSide) => void;
  }
) {
  return (
    <For keyed={false} each={props.paddles}>
      {(p) => (
        <div
          class={styles['inspectPlayer']}
          data-focus-side={p().side}
          style={{
            left: `clamp(var(--ui-space-6), ${(p().x / props.width) * 100}%, 100% - var(--ui-space-6))`,
            top: `${(p().y / props.height) * 100}%`,
            height: `${(p().height / props.height) * 100}%`,
          }}
        >
          <Pressable
            tint={false}
            cue="none"
            pressed={props.follow === p().side}
            aria-label={
              p().side === 'first'
                ? t`Follow left paddle`
                : t`Follow right paddle`
            }
            onPress={() => props.tap(center, p().side)}
          />
        </div>
      )}
    </For>
  );
}

export function CourtInspection(
  props: CourtGeometry & { children: JSX.Element }
): JSX.Element {
  const helpId = createUniqueId();
  const { view, follow, change, tap, reset } = useCamera(props);
  const input = useInspectionPointers(reset, change, tap);
  return (
    <div
      ref={input.ref}
      class={styles['inspectSurface']}
      data-inspecting={String(view().scale > 1)}
      role="group"
      aria-label={t`Court inspection`}
      aria-describedby={helpId}
      tabindex={-1}
    >
      <VisuallyHidden
        id={helpId}
      >{t`Tap a paddle to follow it. Tap the court to zoom or reset. Pinch, scroll or use plus and minus to zoom. Drag or use arrow keys to pan. Escape fits the court.`}</VisuallyHidden>
      <div
        class={styles['projection']}
        style={{
          transform: `translate(${view().x * 100}%, ${view().y * 100}%) scale(${view().scale})`,
        }}
      >
        {props.children}
        <div class={styles['inspectField']}>
          <Pressable
            tint={false}
            cue="none"
            aria-label={view().scale > 1 ? t`Fit court` : t`Zoom in`}
            onPress={() => tap(center)}
          />
        </div>
        <FocusTargets {...props} follow={follow()} tap={tap} />
      </div>
    </div>
  );
}
