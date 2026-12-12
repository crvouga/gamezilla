import { createEffect, createSignal } from 'solid-js';
import {
  capturePointer,
  type createPathGridPointer,
  PATH_TAP_SLOP,
  type PathGridBoardProps,
} from '../path-grid-pointer';
import { center, extent } from './geometry';

type Point = { x: number; y: number };
const fit = { x: 0, y: 0, scale: 1 };
const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(n, high));

function camera() {
  let view = fit;
  const [transform, setTransform] = createSignal('none');
  function change(from: Point, to: Point, ratio: number) {
    const scale = clamp(view.scale * ratio, 1, 4);
    const factor = scale / view.scale;
    const x = clamp(to.x - (from.x - view.x) * factor, 1 - scale, 0);
    const y = clamp(to.y - (from.y - view.y) * factor, 1 - scale, 0);
    view = { x, y, scale };
    setTransform(
      scale === 1
        ? 'none'
        : `translate(${100 * x}%, ${100 * y}%) scale(${scale})`
    );
  }
  return {
    transform,
    zoomed: () => transform() !== 'none',
    change,
    view: () => view,
    reset() {
      view = fit;
      setTransform('none');
    },
  };
}

function contactGeometry(points: Map<number, Point>, box: DOMRect) {
  const [first, second = first] = points.values();
  if (!first || !second) return null;
  return {
    center: {
      x: ((first.x + second.x) / 2 - box.left) / box.width,
      y: ((first.y + second.y) / 2 - box.top) / box.height,
    },
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  };
}

function navigationKeys(
  view: ReturnType<typeof camera>,
  event: KeyboardEvent,
  point: Point
) {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key === '0') view.reset();
  else if (['+', '=', '-'].includes(event.key))
    view.change(point, point, event.key === '-' ? 0.5 : 2);
  else return false;
  event.preventDefault();
  return true;
}

function emptyStart(board: PathGridBoardProps, event: PointerEvent) {
  if (!(event.target instanceof Element)) return false;
  const button = event.target.closest('[data-cell]');
  if (!button) return false;
  const cell = Number(button.getAttribute('data-cell'));
  return (
    !board.endpoints.some((endpoint) => endpoint.cell === cell) &&
    !board.lines.some((line) => line.cells.includes(cell))
  );
}

type Camera = ReturnType<typeof camera>;

function cellCenter(view: Camera, board: PathGridBoardProps, cell: number) {
  const v = view.view();
  const p = center(board, cell);
  const size = extent(board);
  return {
    x: v.x + (p.x / (100 * size.width)) * v.scale,
    y: v.y + (p.y / (100 * size.height)) * v.scale,
  };
}

function revealCell(view: Camera, board: PathGridBoardProps, cell: number) {
  const scale = view.view().scale;
  if (scale === 1) return;
  const point = cellCenter(view, board, cell);
  const marginX = Math.min(0.5, scale / (2 * board.columns));
  const marginY = Math.min(0.5, scale / (2 * board.rows));
  view.change(
    point,
    {
      x: clamp(point.x, marginX, 1 - marginX),
      y: clamp(point.y, marginY, 1 - marginY),
    },
    1
  );
}

function visibleBounds(
  view: Camera,
  root: () => HTMLDivElement | undefined,
  box: DOMRect
) {
  if (view.view().scale === 1) return box;
  return root()?.querySelector('[data-plane]')?.getBoundingClientRect() ?? box;
}

export function createBoardViewport(
  board: PathGridBoardProps,
  root: () => HTMLDivElement | undefined
) {
  const view = camera();
  const points = new Map<number, Point>();
  let navigating = false;
  const enabled = () =>
    board.onTraceStart !== undefined && !(board.editing && board.disabled);
  function release(id: number) {
    points.delete(id);
    if (!points.size) navigating = false;
  }
  function cancelContacts() {
    points.clear();
    navigating = false;
  }
  function move(event: PointerEvent) {
    if (!points.has(event.pointerId)) return false;
    if (!navigating) {
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      return false;
    }
    const box = root()?.getBoundingClientRect();
    if (!box) return false;
    const old = contactGeometry(points, box);
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!old) return navigating;
    const next = contactGeometry(points, box);
    if (next)
      view.change(
        old.center,
        next.center,
        old.distance && next.distance ? next.distance / old.distance : 1
      );
    return true;
  }
  return {
    ...view,
    emptyStart: (e: PointerEvent) => emptyStart(board, e),
    board,
    enabled,
    points,
    release,
    cancelContacts,
    move,
    navigating: () => navigating,
    inspect() {
      navigating = true;
    },
    key(event: KeyboardEvent, cell: number) {
      return (
        enabled() && navigationKeys(view, event, cellCenter(view, board, cell))
      );
    },
    reveal: (cell: number) => revealCell(view, board, cell),
    bounds: (box: DOMRect) => visibleBounds(view, root, box),
  };
}

type Viewport = ReturnType<typeof createBoardViewport>;
type Trace = ReturnType<typeof createPathGridPointer>;

function wheelZoom(board: HTMLElement | undefined, e: WheelEvent) {
  return (
    e.ctrlKey ||
    (!e.deltaX && board?.contains(board.ownerDocument.activeElement))
  );
}
function wheelUnit(mode: number, box: DOMRect) {
  return mode === 1 ? 16 : mode === 2 ? box.height : 1;
}
function wheelNavigation(
  view: Viewport,
  trace: Trace,
  root: () => HTMLDivElement | undefined
) {
  return (e: WheelEvent) => {
    if (!view.enabled() || e.metaKey || e.altKey) return;
    const zoom = wheelZoom(root(), e);
    if (!zoom && view.view().scale === 1) return;
    const box = root()?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    trace.cancel('interrupted', true);
    if (view.points.size) view.inspect();
    const p = {
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
    };
    const unit = wheelUnit(e.deltaMode, box);
    if (zoom) view.change(p, p, Math.exp(-e.deltaY * unit * 0.01));
    else
      view.change(
        p,
        {
          x: p.x - (e.deltaX * unit) / box.width,
          y: p.y - (e.deltaY * unit) / box.height,
        },
        1
      );
  };
}

function zoomAt(view: Viewport, box: DOMRect, e: PointerEvent) {
  const p = {
    x: (e.clientX - box.left) / box.width,
    y: (e.clientY - box.top) / box.height,
  };
  view.change(p, p, view.view().scale === 1 ? 2 : 1 / view.view().scale);
}

function doubleTap(view: Viewport, root: () => HTMLDivElement | undefined) {
  let last: { time: number; point: Point } | undefined;
  let start: Point | undefined;
  function moved(e: PointerEvent) {
    return !start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4;
  }
  return {
    begin(e: PointerEvent) {
      start = { x: e.clientX, y: e.clientY };
    },
    move(e: PointerEvent) {
      if (moved(e)) start = undefined;
    },
    cancel() {
      start = undefined;
      last = undefined;
    },
    end(e: PointerEvent) {
      const box = root()?.getBoundingClientRect();
      if (!start || moved(e) || !box) {
        last = undefined;
        return;
      }
      if (
        last &&
        e.timeStamp - last.time < 350 &&
        Math.hypot(e.clientX - last.point.x, e.clientY - last.point.y) < 16
      ) {
        zoomAt(view, box, e);
        last = undefined;
      } else last = { time: e.timeStamp, point: start };
      start = undefined;
    },
  };
}

function inspection(
  view: Viewport,
  trace: Trace,
  root: () => HTMLDivElement | undefined
) {
  const taps = doubleTap(view, root);
  const pan = createPanTap(view);
  let press: PointerEvent | undefined;
  function cancel() {
    press = undefined;
    pan.cancel();
    taps.cancel();
  }
  function moved(e: PointerEvent) {
    return (
      !press ||
      Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) >
        PATH_TAP_SLOP
    );
  }
  return {
    cancel,
    begin(e: PointerEvent, multi: boolean, empty: boolean) {
      press = multi ? undefined : e;
      pan.begin(e, multi, empty);
      if (multi || !empty || view.board.editing) taps.cancel();
      else taps.begin(e);
    },
    move(e: PointerEvent) {
      if (moved(e)) press = undefined;
      taps.move(e);
      return pan.hold(e);
    },
    end(e: PointerEvent) {
      if (!view.points.has(e.pointerId)) return;
      if (
        press &&
        press.pointerId === e.pointerId &&
        !moved(e) &&
        e.timeStamp - press.timeStamp >= 600
      ) {
        const box = root()?.getBoundingClientRect();
        cancel();
        trace.cancel('interrupted', true);
        if (box) zoomAt(view, box, e);
        return;
      }
      press = undefined;
      pan.end(e);
      taps.end(e);
    },
  };
}
function createPanTap(view: Viewport) {
  let start: { id: number; cell: number; x: number; y: number } | undefined;
  function hold(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return false;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) <= PATH_TAP_SLOP)
      return true;
    start = undefined;
    return false;
  }
  return {
    begin(e: PointerEvent, multi: boolean, empty: boolean) {
      start = undefined;
      if (
        multi ||
        !empty ||
        !view.zoomed() ||
        !view.board.editing ||
        !(e.target instanceof Element)
      )
        return;
      const cell = Number(
        e.target.closest('[data-cell]')?.getAttribute('data-cell')
      );
      start = { id: e.pointerId, cell, x: e.clientX, y: e.clientY };
    },
    hold,
    end(e: PointerEvent) {
      if (start && view.points.has(e.pointerId) && hold(e) && view.enabled())
        view.board.onActivate?.(start.cell);
      start = undefined;
    },
    cancel() {
      start = undefined;
    },
  };
}

function outsideContact(board: HTMLElement | undefined, e: PointerEvent) {
  return (
    board && e.pointerType === 'touch' && !e.composedPath().includes(board)
  );
}
export function boardNavigation(
  view: Viewport,
  trace: Trace,
  root: () => HTMLDivElement | undefined
) {
  const inspect = inspection(view, trace, root);
  const wheel = wheelNavigation(view, trace, root);
  function down(e: PointerEvent) {
    if (!view.enabled() || (e.button !== 0 && e.button !== 1)) {
      trace.down(e);
      return;
    }
    view.points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const multi = view.points.size > 1 || e.button === 1 || view.navigating();
    const empty = view.emptyStart(e);
    inspect.begin(e, multi, empty);
    if (multi || view.board.disabled || (view.zoomed() && empty)) {
      trace.cancel('interrupted', true);
      view.inspect();
      capturePointer(root(), e.pointerId);
      e.preventDefault();
    } else trace.down(e);
  }
  return {
    down,
    cancelInspection: inspect.cancel,
    up(e: PointerEvent) {
      inspect.end(e);
      if (!view.navigating()) trace.up(e);
      view.release(e.pointerId);
    },
    move(e: PointerEvent) {
      if (inspect.move(e)) return;
      if (!view.move(e)) trace.move(e);
    },
    lost(e: PointerEvent) {
      if (view.points.has(e.pointerId)) inspect.cancel();
      trace.lost(e);
      view.release(e.pointerId);
    },
    outside(e: PointerEvent) {
      if (!view.points.size || !outsideContact(root(), e)) return;
      inspect.cancel();
      trace.cancel('interrupted', true);
      view.inspect();
    },
    wheel: (event: WheelEvent) => {
      inspect.cancel();
      wheel(event);
    },
  };
}

const BOARD_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Enter',
  ' ',
]);

const OWNS_KEYS =
  'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="toolbar"], [role="tablist"], [role="radiogroup"], [role="slider"], [role="grid"], [tabindex]:not([tabindex="-1"])';

function unclaimed(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.altKey) return false;
  if (!BOARD_KEYS.has(event.key)) return false;
  const target = event.target;
  if (!(target instanceof Element)) return true;
  const root = target.ownerDocument;
  if (target === root.body || target === root.documentElement) return true;
  return target.closest(OWNS_KEYS) === null;
}

export function createBoardKeyEntry(
  board: Pick<PathGridBoardProps, 'disabled' | 'onActivate' | 'onTraceStart'>,
  host: () => HTMLElement | undefined,
  enter: () => void
): void {
  const playable = (): boolean =>
    board.disabled !== true &&
    (board.onActivate !== undefined || board.onTraceStart !== undefined);
  createEffect(playable, (enabled) => {
    const document = host()?.ownerDocument;
    if (!enabled || document === undefined) return undefined;
    const listener = (event: KeyboardEvent): void => {
      if (!unclaimed(event)) return;
      const target = event.target;
      if (target instanceof Node && host()?.contains(target) === true) return;
      event.preventDefault();
      enter();
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  });
}

export type BoardListeners = {
  readonly release: (event: PointerEvent) => void;
  readonly lose: (event: PointerEvent) => void;
  readonly blur: () => void;
};

export function boardListeners(
  navigation: ReturnType<typeof boardNavigation>,
  owns: (id: number) => boolean,
  blur: () => void
): BoardListeners {
  return {
    release: (event) => {
      if (owns(event.pointerId)) navigation.up(event);
    },
    lose: (event) => {
      if (owns(event.pointerId)) navigation.lost(event);
    },
    blur,
  };
}
