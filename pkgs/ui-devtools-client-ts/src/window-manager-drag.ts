import {
  type WindowDropTarget,
  type WindowFrame,
  windowDropTarget,
} from '@pkgs/ui-devtools-shared-ts/window-layout-geometry';
import { type Accessor, createSignal } from 'solid-js';
import { WINDOW_TAB_BAR_HEIGHT } from './window-manager-types';

export const WINDOW_DRAG_THRESHOLD = 6;

export type WindowDragState = {
  readonly panel: string;
  readonly x: number;
  readonly y: number;
  readonly target: WindowDropTarget | null;
  readonly index: number | null;
  readonly marker: number | null;
};

export type WindowDragController = {
  readonly state: Accessor<WindowDragState | null>;
  readonly down: (panel: string, event: PointerEvent) => void;
  readonly cancel: () => void;
  readonly consumeClick: () => boolean;
};

export type WindowDragOptions = {
  readonly root: () => HTMLElement | undefined;
  readonly frames: () => readonly WindowFrame[];
  readonly enabled: () => boolean;
  readonly tabsOf: (window: string, except: string) => readonly HTMLElement[];
  readonly onDrop: (state: WindowDragState) => void;
};

type Press = {
  readonly panel: string;
  readonly element: EventTarget | null;
  readonly release: () => void;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
};

type PointerHandlers = {
  readonly move: (event: PointerEvent) => void;
  readonly up: (event: PointerEvent) => void;
  readonly cancel: () => void;
};

function insertion(
  tabs: readonly HTMLElement[],
  clientX: number,
  rootLeft: number
): { readonly index: number; readonly marker: number | null } {
  const boxes = tabs.map((tab) => tab.getBoundingClientRect());
  const before = boxes.findIndex((box) => clientX < box.left + box.width / 2);
  const index = before === -1 ? boxes.length : before;
  const edge = boxes[index]?.left ?? boxes[boxes.length - 1]?.right;
  return { index, marker: edge === undefined ? null : edge - rootLeft };
}

export function captureWindowPointer(
  element: EventTarget | null,
  pointerId: number
): boolean {
  if (!(element instanceof Element) || !('setPointerCapture' in element))
    return false;
  try {
    element.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

function locateDrag(
  options: WindowDragOptions,
  panel: string,
  event: PointerEvent
): WindowDragState {
  const box = options.root()?.getBoundingClientRect();
  const at = {
    x: event.clientX - (box?.left ?? 0),
    y: event.clientY - (box?.top ?? 0),
  };
  const base = { panel, ...at, target: null, index: null, marker: null };
  if (box === undefined || box.width <= 0 || box.height <= 0) return base;
  const target = windowDropTarget({
    frames: options.frames(),
    point: { x: at.x / box.width, y: at.y / box.height },
    tabBarHeight: WINDOW_TAB_BAR_HEIGHT / box.height,
  });
  if (target?.zone !== 'tabs') return { ...base, target };
  const tabs = options.tabsOf(target.window, panel);
  return { ...base, target, ...insertion(tabs, event.clientX, box.left) };
}

function listenToPointer(
  element: EventTarget | null,
  handlers: PointerHandlers
): () => void {
  const page = element instanceof Node ? element.ownerDocument : null;
  if (page === null) return () => undefined;
  page.addEventListener('pointermove', handlers.move, true);
  page.addEventListener('pointerup', handlers.up, true);
  page.addEventListener('pointercancel', handlers.cancel, true);
  return () => {
    page.removeEventListener('pointermove', handlers.move, true);
    page.removeEventListener('pointerup', handlers.up, true);
    page.removeEventListener('pointercancel', handlers.cancel, true);
  };
}

export function createWindowDrag(
  options: WindowDragOptions
): WindowDragController {
  const [state, setState] = createSignal<WindowDragState | null>(null);
  let press: Press | null = null;
  let dragged = false;

  const end = (): void => {
    press?.release();
    press = null;
  };
  const move = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId) return;
    if (state() === null) {
      const travel = Math.hypot(
        event.clientX - press.x,
        event.clientY - press.y
      );
      if (travel < WINDOW_DRAG_THRESHOLD) return;
      captureWindowPointer(press.element, event.pointerId);
    }
    setState(locateDrag(options, press.panel, event));
  };
  const cancel = (): void => {
    end();
    setState(null);
  };
  const up = (event: PointerEvent): void => {
    if (press === null || event.pointerId !== press.pointerId) return;
    const current = state();
    end();
    if (current === null) return;
    dragged = true;
    setState(null);
    options.onDrop(locateDrag(options, current.panel, event));
  };
  const follow = (element: EventTarget | null): (() => void) =>
    listenToPointer(element, { move, up, cancel });

  return {
    state,
    down: (panel, event) => {
      end();
      dragged = false;
      if (!options.enabled() || event.button !== 0) return;
      press = {
        panel,
        element: event.currentTarget,
        release: follow(event.currentTarget),
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    },
    cancel,
    consumeClick: () => {
      const was = dragged;
      dragged = false;
      return was;
    },
  };
}
