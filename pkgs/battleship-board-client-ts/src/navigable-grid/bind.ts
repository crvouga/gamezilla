import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { type Camera, FIT, moveCamera, type Point } from './camera';
import { contactGesture, type ShipDrag } from './contact';

type GridPorts = {
  view: () => Camera;
  setView: (c: Camera) => void;
  pickup: (cell: string) => ShipDrag | undefined;
};
type Gesture = ReturnType<typeof contactGesture>;
type Navigate = (from: Point, to: Point, factor: number) => void;
type Grid = {
  root: HTMLElement;
  ports: GridPorts;
  gesture: Gesture;
  navigate: Navigate;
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

function bindRootPress({ root, gesture, opts }: Grid) {
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button === 0) gesture.down(e.pointerId, point(e), cellOf(e.target));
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

const wheelUnit = (e: WheelEvent, root: HTMLElement) =>
  e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;

function bindWheel({ root, ports, gesture, navigate, opts }: Grid) {
  root.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && ports.view().scale === 1) return;
      e.preventDefault();
      gesture.cancel();
      const p = point(e);
      const unit = wheelUnit(e, root);
      if (e.ctrlKey) navigate(p, p, Math.exp((-e.deltaY * unit) / 300));
      else
        navigate(p, { x: p.x - e.deltaX * unit, y: p.y - e.deltaY * unit }, 1);
    },
    { ...opts, passive: false }
  );
}

function bindKeys({ root, ports, gesture, navigate, opts }: Grid) {
  root.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' || e.key === '0') {
        gesture.cancel();
        ports.setView(FIT);
        return;
      }
      if (!['+', '=', '-'].includes(e.key) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const target = e.target instanceof Element ? e.target : root;
      const box = target.getBoundingClientRect();
      const at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      navigate(at, at, e.key === '-' ? 1 / 1.5 : 1.5);
    },
    opts
  );
}

export function bindGrid(root: HTMLElement, ports: GridPorts) {
  const abort = new AbortController();
  const opts = { signal: abort.signal };
  const navigate: Navigate = (from, to, factor) =>
    ports.setView(
      moveCamera(ports.view(), root.getBoundingClientRect(), {
        from,
        to,
        factor,
      })
    );
  const gesture = contactGesture({
    pickup: ports.pickup,
    navigate,
    magnified: () => ports.view().scale > 1,
    cellAt: (p) => cellAtPoint(root.ownerDocument, root, p),
  });
  const grid: Grid = { root, ports, gesture, navigate, opts };
  bindContacts(grid);
  bindWheel(grid);
  bindKeys(grid);
  const stopResize = observeElementResize(root, () => {
    const at = { x: 0, y: 0 };
    navigate(at, at, 1);
  });
  const reset = () => {
    gesture.cancel();
    ports.setView(FIT);
  };
  const win = window;
  win.addEventListener('resize', reset, opts);
  return () => {
    stopResize();
    abort.abort();
    gesture.cancel();
  };
}
