import { onSettled } from 'solid-js';
import './board.css';

type Point = { x: number; y: number };
const point = (e: PointerEvent): Point => ({
  x: e.clientX,
  y: e.clientY,
});
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function within(rect: DOMRect, at: Point) {
  return (
    at.x >= rect.left &&
    at.x < rect.right &&
    at.y >= rect.top &&
    at.y < rect.bottom
  );
}
class TableContacts {
  constructor(private readonly root: HTMLElement) {}
  readonly contacts = new Map<number, Point>();
  pickup: HTMLButtonElement | undefined;
  suppress = false;
  private position: string | undefined;
  viewport() {
    return this.root.querySelector<HTMLElement>('[data-hearts-viewport]');
  }
  restore() {
    this.pickup?.style.removeProperty('transform');
    this.pickup?.removeAttribute('data-picked-up');
    this.root.removeAttribute('data-dragging');
    this.pickup = undefined;
  }
  cancel() {
    this.restore();
    this.contacts.clear();
    this.suppress = true;
  }
  down(e: PointerEvent) {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const target = e.target;
    if (!this.contacts.size && !this.root.contains(target)) return;
    const at = point(e);
    this.contacts.set(e.pointerId, at);
    if (this.contacts.size > 1 || !e.isPrimary) {
      this.restore();
      this.suppress = true;
      return;
    }
    this.suppress = false;
    this.position = this.root.dataset['position'];
    this.pickup = this.pickupAt(target);
  }
  private pickupAt(target: Element): HTMLButtonElement | undefined {
    if (this.root.dataset['reviewing']) return undefined;
    const card = target.closest<HTMLButtonElement>('button[data-card]');
    if (!card || !this.root.contains(card)) return undefined;
    if (card.getAttribute('aria-disabled') === 'true') return undefined;
    return card;
  }
  move(e: PointerEvent) {
    const start = this.contacts.get(e.pointerId);
    if (!start) return;
    const at = point(e);
    if (!this.suppress && distance(start, at) < 8) return;
    const pickup = this.pickup;
    if (!pickup) {
      this.suppress = true;
      return;
    }
    if (!this.suppress) {
      pickup.setPointerCapture(e.pointerId);
      this.suppress = true;
      pickup.dataset['pickedUp'] = 'true';
      this.root.dataset['dragging'] = 'true';
    }
    pickup.style.transform = `translate(${at.x - start.x}px, ${at.y - start.y}px)`;
  }
  up(e: PointerEvent) {
    if (!this.contacts.delete(e.pointerId)) return;
    if (this.position !== this.root.dataset['position']) {
      this.cancel();
      return;
    }
    const card = this.pickup;
    const dropped = this.droppedOnFelt(e);
    this.restore();
    if (dropped && card && this.canActivate(card)) card.click();
  }
  private droppedOnFelt(e: PointerEvent): boolean {
    const pickup = this.pickup;
    if (!pickup || !this.suppress) return false;
    const rect = this.viewport()?.getBoundingClientRect();
    return !!rect && within(rect, point(e));
  }
  private canActivate(card: HTMLButtonElement) {
    return (
      this.root.contains(card) &&
      card.getAttribute('aria-pressed') !== 'true' &&
      card.getAttribute('aria-disabled') !== 'true'
    );
  }
}

function tableInput(root: HTMLElement, signal: AbortSignal) {
  const win = root.ownerDocument.defaultView;
  if (!win) return;
  const input = new TableContacts(root);
  signal.addEventListener('abort', () => input.cancel(), { once: true });
  listen({
    root,
    win,
    signal,
    down: (e) => input.down(e),
    move: (e) => input.move(e),
    up: (e) => input.up(e),
    cancel: () => input.cancel(),
    suppress: () => input.suppress,
  });
}

type Handlers = {
  root: HTMLElement;
  win: Window;
  signal: AbortSignal;
  down(e: PointerEvent): void;
  move(e: PointerEvent): void;
  up(e: PointerEvent): void;
  cancel(): void;
  suppress(): boolean;
};
function listen(h: Handlers) {
  const options = { capture: true, signal: h.signal };
  h.root.ownerDocument.addEventListener('pointerdown', h.down, options);
  h.root.ownerDocument.addEventListener('pointermove', h.move, options);
  h.root.ownerDocument.addEventListener('pointerup', h.up, options);
  h.root.ownerDocument.addEventListener('pointercancel', h.cancel, options);
  h.root.addEventListener(
    'lostpointercapture',
    (e) => {
      if (e.buttons) h.cancel();
    },
    options
  );
  h.win.addEventListener('blur', h.cancel, { signal: h.signal });
  h.root.ownerDocument.addEventListener('visibilitychange', h.cancel, options);
  h.win.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') h.cancel();
    },
    options
  );
  h.root.addEventListener(
    'click',
    (e) => {
      if (h.suppress() && e.detail > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    options
  );
}

export function createHeartsInput() {
  let root: HTMLElement | undefined;
  onSettled(() => {
    if (!root) return undefined;
    const controller = new AbortController();
    tableInput(root, controller.signal);
    return () => controller.abort();
  });
  return {
    bind: (element: HTMLElement) => {
      root = element;
    },
  };
}
