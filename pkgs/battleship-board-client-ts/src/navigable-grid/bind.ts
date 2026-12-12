import type { useTimers } from '@pkgs/clock-client-ts/solid';
import { contactGesture, type Point, type ShipDrag } from './contact';

type GridPorts = {
  timers: ReturnType<typeof useTimers>;
  hold: ((cell: string) => boolean) | undefined;
  cancelAim: () => void;
  pickup: (cell: string) => ShipDrag | undefined;
};
type Gesture = ReturnType<typeof contactGesture>;
type Grid = {
  root: HTMLElement;
  ports: GridPorts;
  gesture: Gesture;
  opts: { signal: AbortSignal };
};

const point = (event: MouseEvent): Point => ({
  x: event.clientX,
  y: event.clientY,
});

const cellOf = (target: EventTarget | null): string | null => {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>('[data-cell]')?.dataset['cell'] ?? null;
};

function cellAtPoint(doc: Document, root: HTMLElement, { x, y }: Point) {
  const node = doc.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cell]');
  return node && root.contains(node) ? (node.dataset['cell'] ?? null) : null;
}

function bindOutsidePress({ root, gesture, opts }: Grid) {
  root.ownerDocument.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Node && root.contains(e.target)))
        gesture.cancel();
    },
    { ...opts, capture: true }
  );
}

function bindRootPress({ root, gesture, opts, ports }: Grid) {
  let timer: unknown;
  const clear = () => {
    if (timer !== undefined) ports.timers.clearTimeout(timer);
  };
  opts.signal.addEventListener('abort', clear);
  root.addEventListener(
    'contextmenu',
    (e) => {
      if (gesture.suppressClick()) e.preventDefault();
    },
    opts
  );
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      clear();
      if (gesture.active(e.pointerId)) gesture.cancel();
      gesture.down(e.pointerId, point(e), cellOf(e.target));
      if (e.pointerType === 'touch' && !e.isPrimary) {
        gesture.cancel();
        return;
      }
      if (ports.hold)
        timer = ports.timers.setTimeout(() => gesture.hold(e.pointerId), 500);
    },
    opts
  );
}

function bindDocumentMoves({ root, gesture, opts }: Grid) {
  const doc = root.ownerDocument;
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (!gesture.active(e.pointerId)) return;
      gesture.move(e.pointerId, point(e));
      if (
        gesture.suppressClick() &&
        e.isTrusted &&
        !root.hasPointerCapture(e.pointerId) &&
        e.buttons
      ) {
        root.setPointerCapture(e.pointerId);
      }
    },
    opts
  );
  doc.addEventListener(
    'pointerup',
    (e) => gesture.up(e.pointerId, point(e)),
    opts
  );
  doc.addEventListener(
    'pointercancel',
    (e) => {
      if (gesture.active(e.pointerId)) gesture.cancel();
    },
    opts
  );
}

function bindCaptureLoss({ root, gesture, opts }: Grid) {
  root.addEventListener(
    'lostpointercapture',
    (e) => {
      if (e.target === root && gesture.active(e.pointerId)) gesture.cancel();
    },
    opts
  );
  const win = window;
  win.addEventListener('blur', gesture.cancel, opts);
  root.ownerDocument.addEventListener('visibilitychange', gesture.cancel, opts);
}

function bindClickSuppression({ root, gesture, opts }: Grid) {
  root.addEventListener(
    'click',
    (e) => {
      if (gesture.suppressClick() && e.detail) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { ...opts, capture: true }
  );
}

function bindContacts(grid: Grid) {
  bindOutsidePress(grid);
  bindRootPress(grid);
  bindDocumentMoves(grid);
  bindCaptureLoss(grid);
  bindClickSuppression(grid);
}

export function bindGrid(root: HTMLElement, ports: GridPorts) {
  const abort = new AbortController();
  const opts = { signal: abort.signal };
  const gesture = contactGesture({
    pickup: ports.pickup,
    cancelAim: ports.cancelAim,
    hold: ports.hold ?? (() => false),
    cellAt: (p) => cellAtPoint(root.ownerDocument, root, p),
  });
  bindContacts({ root, ports, gesture, opts });
  root.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        gesture.cancel();
        ports.cancelAim();
      }
    },
    opts
  );
  return () => {
    abort.abort();
    gesture.cancel();
  };
}
