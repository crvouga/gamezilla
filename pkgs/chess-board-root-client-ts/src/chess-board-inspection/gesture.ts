import type { Timers } from '@pkgs/clock-shared-ts/types';
import { attemptQuietly } from '../attempt-quietly';
import { type Camera, CENTER, FIT, type Point, reframe, span } from './camera';

type Direction = 'back' | 'forward' | 'start' | 'end';
type Options = {
  readonly turn: () => void;
  readonly readOnly: () => boolean;
  readonly rewind: () => boolean;
  readonly canBrowse: () => boolean;
  readonly browse: (direction: Direction) => void;
  readonly cancelPlay: () => void;
  readonly mayInspect: () => boolean;
  readonly mayHold: () => boolean;
  readonly timers: Timers;
  readonly read: (point: Point) => void;
  readonly paint: (view: Camera) => void;
};

function consume(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export class InspectionGesture {
  private origin: Point | undefined;
  private view = FIT;
  private readonly pointers = new Map<number, Point>();
  private claimed = false;
  private hold: unknown;
  private tracking: AbortController | undefined;
  private readonly listeners = new AbortController();

  constructor(
    private readonly viewport: HTMLElement,
    private readonly opts: Options
  ) {
    const capture = { capture: true, signal: this.listeners.signal };
    viewport.addEventListener('pointerdown', this.down, capture);
    viewport.addEventListener('wheel', this.wheel, {
      ...capture,
      passive: false,
    });
    viewport.addEventListener('keydown', this.key, capture);
    const win = viewport.ownerDocument.defaultView;
    viewport.addEventListener('lostpointercapture', this.lost, capture);
    win?.addEventListener('blur', this.interrupt, capture);
    viewport.ownerDocument.addEventListener(
      'visibilitychange',
      this.interrupt,
      capture
    );
  }

  private track() {
    if (this.tracking) return;
    this.tracking = new AbortController();
    const capture = { capture: true, signal: this.tracking.signal };
    this.viewport.addEventListener('pointermove', this.move, capture);
    this.viewport.addEventListener('pointerup', this.end, capture);
    this.viewport.addEventListener('pointercancel', this.end, capture);
  }

  private untrack() {
    this.tracking?.abort();
    this.tracking = undefined;
  }

  private clearHold() {
    if (this.hold === undefined) return;
    this.opts.timers.clearTimeout(this.hold);
    this.hold = undefined;
  }

  private readonly interrupt = () => {
    this.clearHold();
    this.preview(undefined);
    this.origin = undefined;
    this.pointers.clear();
    this.untrack();
    this.claimed = false;
    this.opts.cancelPlay();
  };

  dispose() {
    this.listeners.abort();
    this.untrack();
    this.clearHold();
  }

  fit = () => {
    this.paint(FIT);
    this.viewport
      .querySelector<HTMLElement>('[role="application"]')
      ?.focus({ preventScroll: true });
  };

  private paint(view: Camera) {
    this.view = view;
    this.opts.paint(view);
  }

  private point(p: Point, rect = this.viewport.getBoundingClientRect()): Point {
    const width = rect.width || 1;
    return { x: (p.x - rect.left) / width, y: (p.y - rect.top) / width };
  }

  private claim() {
    this.clearHold();
    if (!this.claimed) this.opts.cancelPlay();
    this.preview(undefined);
    this.origin = undefined;
    this.claimed = true;
    for (const id of this.pointers.keys()) {
      attemptQuietly(() => this.viewport.setPointerCapture(id));
    }
  }

  private ignores(e: PointerEvent): boolean {
    if (!this.opts.mayInspect()) return true;
    if (e.target instanceof Element && e.target.closest('[data-chess-fit]'))
      return true;
    return e.button !== 0 && e.button !== 1;
  }

  private awaitsHold(e: PointerEvent): boolean {
    return (
      this.pointers.size === 1 &&
      this.view.scale === 1 &&
      e.button === 0 &&
      !this.claimed
    );
  }

  private zoomInAt(point: Point) {
    const anchor = this.point(point);
    this.paint(reframe(this.view, anchor, anchor, 2));
  }

  private readonly down = (e: PointerEvent) => {
    if (this.ignores(e)) return;
    const point = { x: e.clientX, y: e.clientY };
    this.clearHold();
    this.track();
    this.pointers.set(e.pointerId, point);
    if (this.awaitsHold(e)) {
      this.origin = point;
      this.hold = this.opts.timers.setTimeout(() => {
        if (!this.opts.mayHold()) return;
        this.claim();
        this.zoomInAt(point);
      }, 550);
      return;
    }
    consume(e);
    this.claim();
    if (e.button === 1 && this.view.scale === 1) this.zoomInAt(point);
  };

  private trackTravel(e: PointerEvent, old: Point) {
    const from = this.origin ?? old;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4)
      this.clearHold();
    if (this.origin && this.opts.mayHold())
      this.preview(this.swipe(e, this.origin));
  }

  private readonly move = (e: PointerEvent) => {
    const old = this.pointers.get(e.pointerId);
    if (!old) return;
    if (!this.claimed) {
      this.trackTravel(e, old);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    consume(e);
    const before = span(this.pointers);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = span(this.pointers);
    if (!before || !after) return;
    const rect = this.viewport.getBoundingClientRect();
    const zoom =
      before.distance && after.distance ? after.distance / before.distance : 1;
    this.paint(
      reframe(
        this.view,
        this.point(before.center, rect),
        this.point(after.center, rect),
        zoom
      )
    );
  };

  private travel(e: PointerEvent) {
    const from = this.origin;
    this.preview(undefined);
    this.origin = undefined;
    if (!from || e.type !== 'pointerup' || !this.opts.mayHold()) return;
    const action = this.swipe(e, from) ?? this.tap(e, from);
    if (!action) return;
    consume(e);
    this.opts.cancelPlay();
    if (action === 'flip') this.opts.turn();
    else this.opts.browse(action);
  }

  private preview(action: Direction | 'flip' | undefined) {
    if (this.viewport.dataset['travel'] === action) return;
    if (!action) delete this.viewport.dataset['travel'];
    else this.viewport.dataset['travel'] = action;
  }

  private swipe(e: PointerEvent, from: Point) {
    const dx = e.clientX - from.x;
    const x = Math.abs(dx),
      y = Math.abs(e.clientY - from.y);
    const width = this.viewport.clientWidth;
    const threshold = Math.max(32, width / 9);
    if (y >= threshold && y > x * 1.5) return 'flip';
    if (!this.opts.canBrowse() || x < threshold || x <= y * 1.5)
      return undefined;
    if (x > (width || Infinity) * 0.65) return dx < 0 ? 'end' : 'start';
    return dx < 0 ? 'forward' : 'back';
  }

  private tap(e: PointerEvent, from: Point): Direction | undefined {
    if (!this.opts.canBrowse()) return undefined;
    const dx = e.clientX - from.x,
      dy = e.clientY - from.y;
    if (Math.hypot(dx, dy) >= 8) return undefined;
    if (this.opts.readOnly())
      return this.point(from).x < 0.5 ? 'back' : 'forward';
    if (this.opts.rewind()) return 'back';
    return undefined;
  }

  private readonly end = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (!this.claimed) this.travel(e);
    this.clearHold();
    if (this.claimed) {
      consume(e);
      if (this.view.scale > 1 && e.type === 'pointerup') {
        const at = this.point({ x: e.clientX, y: e.clientY });
        this.opts.read({
          x: (at.x - this.view.x) / this.view.scale,
          y: (at.y - this.view.y) / this.view.scale,
        });
      }
    }
    if (this.pointers.size === 0) {
      this.claimed = false;
      this.untrack();
    }
  };

  private readonly lost = (e: PointerEvent) => {
    if (e.target === this.viewport || !this.claimed) this.end(e);
  };

  private acceptsWheel(e: WheelEvent) {
    if (!this.opts.mayInspect() || e.metaKey || e.altKey || e.shiftKey)
      return false;
    const focused = this.viewport.contains(
      this.viewport.ownerDocument.activeElement
    );
    return this.view.scale > 1 || ((focused || e.ctrlKey) && e.deltaY < 0);
  }

  private readonly wheel = (e: WheelEvent) => {
    if (!this.acceptsWheel(e)) return;
    consume(e);
    this.interrupt();
    const unit =
      e.deltaMode === 1
        ? 16
        : e.deltaMode === 2
          ? this.viewport.clientWidth
          : 1;
    const anchor = this.point({ x: e.clientX, y: e.clientY });
    const zoom = e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX);
    const to = zoom
      ? anchor
      : this.point({
          x: e.clientX - e.deltaX * unit,
          y: e.clientY - e.deltaY * unit,
        });
    this.paint(
      reframe(
        this.view,
        anchor,
        to,
        zoom ? Math.exp((-e.deltaY * unit) / 320) : 1
      )
    );
  };

  private readonly key = (e: KeyboardEvent) => {
    if (!this.opts.mayInspect() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.view.scale === 1 && this.shortcut(e)) return;
    if (e.key === '+' || e.key === '=') {
      consume(e);
      this.opts.cancelPlay();
      this.paint(reframe(this.view, CENTER, CENTER, 1.5));
    } else if (this.view.scale > 1) {
      this.navigate(e);
    }
  };

  private shortcut(e: KeyboardEvent) {
    const keys: Record<string, Direction> = {
      PageUp: 'back',
      PageDown: 'forward',
      Home: 'start',
      End: 'end',
    };
    const direction = keys[e.key];
    const turn = e.key.toLowerCase() === 'f';
    if (!turn && !(direction && this.opts.canBrowse())) return false;
    consume(e);
    this.interrupt();
    if (turn) this.opts.turn();
    else if (direction) this.opts.browse(direction);
    return true;
  }

  private navigate(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === '0') {
      consume(e);
      this.fit();
    } else if (e.key === '-') {
      consume(e);
      this.paint(reframe(this.view, CENTER, CENTER, 1 / 1.5));
    } else if (e.key.startsWith('Arrow')) {
      consume(e);
      const x = Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight');
      const y = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
      this.paint(
        reframe(
          this.view,
          CENTER,
          { x: CENTER.x + x / 4, y: CENTER.y + y / 4 },
          1
        )
      );
    }
  }
}
