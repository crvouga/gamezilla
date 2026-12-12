import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import styles from './disc-drop-board.module.css';
import type { DiscDropBoardProps } from './index';

type RackViewportProps = {
  board: DiscDropBoardProps;
  enabled: boolean;
  preview: (column: number | null) => void;
  inspect: (value: boolean) => void;
  register: (toggle: () => void) => void;
  commit: (column: number) => void;
  focusDisc: (side: 1 | 2) => void;
  children: JSX.Element;
};
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

function rackCamera(frame: HTMLElement, props: RackViewportProps) {
  let scale = 1;
  let x = 0;
  let y = 0;
  function move(from: Point, to: Point, factor: number) {
    const rect = frame.getBoundingClientRect();
    const next =
      factor <= 1 && scale * factor < 1.001 ? 1 : clamp(scale * factor, 1, 3);
    const ratio = next / scale;
    x = clamp(
      to.x - rect.left - (from.x - rect.left - x) * ratio,
      rect.width * (1 - next),
      0
    );
    y = clamp(
      to.y - rect.top - (from.y - rect.top - y) * ratio,
      rect.height * (1 - next),
      0
    );
    scale = next;
    frame.style.setProperty(
      '--rack-transform',
      `translate(${x}px,${y}px) scale(${scale})`
    );
    frame.dataset['zoom'] = String(scale);
    props.inspect(scale > 1);
  }
  function toggle(anchor?: Point) {
    const rect = frame.getBoundingClientRect();
    const center = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    move(anchor ?? center, anchor ?? center, scale === 1 ? 2 : 1 / scale);
  }
  return { move, toggle, enlarged: () => scale > 1 };
}

function rackColumnAt(frame: HTMLElement, event: PointerEvent) {
  const node = frame.ownerDocument
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>('[data-column]');
  return node && frame.contains(node) ? Number(node.dataset['column']) : null;
}

function moveContact(
  event: PointerEvent,
  contacts: Map<number, Point>,
  camera: ReturnType<typeof rackCamera>
) {
  const previous = contacts.get(event.pointerId);
  if (!previous) return;
  const point = { x: event.clientX, y: event.clientY };
  contacts.set(event.pointerId, point);
  const other = [...contacts].find(([id]) => id !== event.pointerId)?.[1];
  if (other) {
    const oldDistance = distance(previous, other);
    if (oldDistance > 0)
      camera.move(
        middle(previous, other),
        middle(point, other),
        distance(point, other) / oldDistance
      );
  } else if (camera.enlarged()) camera.move(previous, point, 1);
}

function verticalSwipe(origin: Point, event: PointerEvent) {
  const dy = Math.abs(event.clientY - origin.y);
  return dy > 12 && dy > 2 * Math.abs(event.clientX - origin.x);
}
type Aim = { cells: readonly number[]; origin: Point };

type RackGesture = {
  readonly frame: HTMLElement;
  readonly props: RackViewportProps;
  readonly camera: ReturnType<typeof rackCamera>;
  readonly contacts: Map<number, Point>;
  readonly session: {
    aim: Aim | null;
    still: Point | null;
    cancelHold?: (() => void) | undefined;
  };
  readonly timers: ReturnType<typeof useOptionalTimers>;
  readonly cue: ReturnType<typeof useUiCue>;
};

function cancelHold(gesture: RackGesture) {
  gesture.session.cancelHold?.();
  gesture.session.cancelHold = undefined;
  gesture.session.still = null;
}
function cancelAim(gesture: RackGesture): void {
  cancelHold(gesture);
  delete gesture.frame.dataset['aiming'];
  gesture.session.aim = null;
  gesture.props.preview(null);
}

function holdRack(g: RackGesture, event: PointerEvent) {
  const origin = { x: event.clientX, y: event.clientY };
  const {
    timers,
    props: { board },
  } = g;
  g.session.still = origin;
  if (!timers || g.camera.enlarged()) return;
  const target =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-cell]')
      : null;
  const disc = Number(target?.dataset['disc']);
  const cells = board.cells;
  const handle = timers.setTimeout(() => {
    cancelAim(g);
    if (cells !== board.cells) return;
    if ((disc === 1 || disc === 2) && cells.includes(0))
      g.props.focusDisc(disc);
    else g.camera.toggle(origin);
    g.cue('tick');
  }, 650);
  g.session.cancelHold = () => timers.clearTimeout(handle);
}

function capture(frame: HTMLElement, event: PointerEvent) {
  const target =
    event.target instanceof Element
      ? event.target.closest('[data-column]')
      : null;
  (target ?? frame).setPointerCapture(event.pointerId);
}
function pointerDown(gesture: RackGesture, event: PointerEvent): void {
  if (!event.isTrusted || event.button !== 0) return;
  const { frame, props, camera, contacts, session } = gesture;
  const column = rackColumnAt(frame, event);
  const playable =
    contacts.size === 0 &&
    event.isPrimary &&
    !camera.enlarged() &&
    props.board.interactive;
  cancelAim(gesture);
  contacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (playable && column !== null) {
    session.aim = {
      cells: props.board.cells,
      origin: { x: event.clientX, y: event.clientY },
    };
    props.preview(column);
    frame.dataset['aiming'] = 'true';
  } else delete frame.dataset['aiming'];
  if (contacts.size === 1 && event.isPrimary) holdRack(gesture, event);
  if (event.pointerType === 'touch') event.preventDefault();
  capture(frame, event);
}

function withinTap(point: Point, event: PointerEvent) {
  return distance(point, { x: event.clientX, y: event.clientY }) < 9;
}
function pointerUp(gesture: RackGesture, event: PointerEvent): void {
  const { frame, props, camera, contacts, session } = gesture;
  if (!contacts.delete(event.pointerId)) return;
  const start = session.aim;
  const fit = session.still && withinTap(session.still, event);
  const column = rackColumnAt(frame, event);
  cancelAim(gesture);
  if (camera.enlarged()) {
    if (!fit) return;
    camera.toggle();
    gesture.cue('tick');
    return;
  }
  if (
    !start ||
    column === null ||
    start.cells !== props.board.cells ||
    !props.board.interactive
  )
    return;
  if (event.pointerType === 'mouse') props.preview(column);
  props.commit(column);
}

function pointerMove(gesture: RackGesture, event: PointerEvent): void {
  const { frame, props, camera, contacts, session } = gesture;
  if (!contacts.has(event.pointerId)) return;
  if (session.still && !withinTap(session.still, event)) cancelHold(gesture);
  moveContact(event, contacts, camera);
  if (session.aim && verticalSwipe(session.aim.origin, event)) {
    cancelAim(gesture);
  }
  if (session.aim) props.preview(rackColumnAt(frame, event) ?? -1);
}

function interruptAll(gesture: RackGesture): void {
  gesture.contacts.clear();
  cancelAim(gesture);
}

type Ports = Pick<RackGesture, 'timers' | 'cue'>;
function rackPointers(
  frame: HTMLElement,
  props: RackViewportProps,
  ports: Ports
) {
  const gesture: RackGesture = {
    frame,
    props,
    camera: rackCamera(frame, props),
    contacts: new Map<number, Point>(),
    ...ports,
    session: { aim: null, still: null },
  };
  return {
    down: (event: PointerEvent) => pointerDown(gesture, event),
    move: (event: PointerEvent) => pointerMove(gesture, event),
    up: (event: PointerEvent) => pointerUp(gesture, event),
    interrupt: () => interruptAll(gesture),
    contacts: gesture.contacts,
    camera: gesture.camera,
    focusDisc: (disc: 1 | 2) => {
      props.focusDisc(disc);
      ports.cue('tick');
    },
  };
}

function arrowPan(key: string): Point {
  return {
    x: key === 'ArrowLeft' ? 48 : key === 'ArrowRight' ? -48 : 0,
    y: key === 'ArrowUp' ? 48 : key === 'ArrowDown' ? -48 : 0,
  };
}

function shortcut(p: ReturnType<typeof rackPointers>, event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  if (!['i', 'r', 'y'].includes(key)) return false;
  event.preventDefault();
  if (!event.repeat) {
    p.interrupt();
    if (key === 'i') p.camera.toggle();
    else p.focusDisc(key === 'r' ? 1 : 2);
  }
  return true;
}

function bindRackNavigation(
  frame: HTMLElement,
  p: ReturnType<typeof rackPointers>,
  options: AddEventListenerOptions
) {
  frame.addEventListener(
    'wheel',
    (event) => {
      if (event.metaKey || event.altKey || !event.deltaY) return;
      if (!event.ctrlKey && !p.camera.enlarged() && event.deltaY > 0) return;
      event.preventDefault();
      p.interrupt();
      const anchor = { x: event.clientX, y: event.clientY };
      const units =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? frame.clientHeight
            : 1;
      p.camera.move(anchor, anchor, Math.exp((-event.deltaY * units) / 300));
    },
    { ...options, passive: false }
  );
  frame.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (shortcut(p, event)) return;
      if (event.key === 'Escape') {
        p.interrupt();
        if (p.camera.enlarged()) p.camera.toggle();
      }
      if (!p.camera.enlarged() || !event.key.startsWith('Arrow')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      p.camera.move({ x: 0, y: 0 }, arrowPan(event.key), 1);
    },
    { ...options, capture: true }
  );
}
function bindRack(frame: HTMLElement, props: RackViewportProps, ports: Ports) {
  const p = rackPointers(frame, props, ports);
  const abort = new AbortController();
  const options = { signal: abort.signal };
  props.register(() => {
    p.interrupt();
    p.camera.toggle();
  });
  frame.addEventListener('pointerdown', p.down, options);
  frame.addEventListener('pointermove', p.move, options);
  frame.addEventListener('pointerup', p.up, options);
  frame.addEventListener('pointercancel', p.interrupt, options);
  frame.addEventListener(
    'lostpointercapture',
    (event) => {
      if (p.contacts.has(event.pointerId)) p.interrupt();
    },
    options
  );
  frame.addEventListener(
    'click',
    (event) => {
      if (p.camera.enlarged() || (event.isTrusted && event.detail > 0)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { ...options, capture: true }
  );
  bindRackNavigation(frame, p, options);
  const win = frame.ownerDocument.defaultView;
  win?.addEventListener('blur', p.interrupt, options);
  win?.addEventListener(
    'pointerdown',
    (event) => {
      if (
        p.contacts.size &&
        event.target instanceof Node &&
        !frame.contains(event.target)
      )
        p.interrupt();
    },
    { ...options, capture: true }
  );
  const stopResize = observeElementResize(frame, () => {
    if (p.camera.enlarged()) p.camera.move({ x: 0, y: 0 }, { x: 0, y: 0 }, 1);
  });

  return () => {
    p.interrupt();
    abort.abort();
    stopResize();
  };
}

/** Magnification lives on the columns; the instruction and fit control stay reachable. */
export function RackViewport(props: RackViewportProps): JSX.Element {
  const ports = { timers: useOptionalTimers(), cue: useUiCue() };
  const [frame, setFrame] = createSignal<HTMLDivElement>();
  createEffect(
    () => (props.enabled ? frame() : undefined),
    (element) => (element ? bindRack(element, props, ports) : undefined)
  );
  return (
    <div
      ref={setFrame}
      data-gestures={props.enabled ? 'true' : undefined}
      class={styles['viewport']}
    >
      <div class={styles['plane']}>{props.children}</div>
    </div>
  );
}
