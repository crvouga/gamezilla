import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Maximize2Icon, Minimize2Icon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

function middle(a: Contact, b: Contact): Contact {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const distance = (a: Contact, b: Contact) => Math.hypot(a.x - b.x, a.y - b.y);

type BoardZoom = {
  zoom: (from: Contact, to: Contact, ratio: number) => void;
  reset: () => void;
};

function createBoardZoom(
  viewport: HTMLElement,
  board: HTMLElement,
  changed: (custom: boolean) => void
): BoardZoom {
  let scale = 1;
  let baseWidth = 0;
  const engage = (before: DOMRect) => {
    if (baseWidth) return;
    viewport.dataset['gestureZoom'] = 'true';
    baseWidth = before.width;
    viewport.style.height = `${viewport.getBoundingClientRect().height}px`;
    board.style.width = `${baseWidth}px`;
  };
  const zoom = (from: Contact, to: Contact, ratio: number) => {
    const before = board.getBoundingClientRect();
    engage(before);
    const fit = Math.min(
      1,
      viewport.clientWidth / baseWidth,
      viewport.clientHeight / (before.height / scale)
    );
    const next = Math.max(fit, Math.min(3, scale * ratio));
    const growth = next / scale;
    scale = next;
    board.style.zoom = String(next);
    const after = board.getBoundingClientRect();
    viewport.scrollLeft += after.left + (from.x - before.left) * growth - to.x;
    viewport.scrollTop += after.top + (from.y - before.top) * growth - to.y;
    changed(true);
  };
  const reset = () => {
    scale = 1;
    baseWidth = 0;
    delete viewport.dataset['gestureZoom'];
    board.style.removeProperty('zoom');
    board.style.removeProperty('width');
    viewport.style.removeProperty('height');
    changed(false);
  };
  return { zoom, reset };
}

function panOrPinch(
  viewport: HTMLElement,
  zoom: BoardZoom['zoom'],
  previous: Contacts,
  current: Contacts
): void {
  const [a, b] = [...previous.values()];
  const [c, d] = [...current.values()];
  if (!a || !c) return;
  if (b && d) {
    zoom(
      middle(a, b),
      middle(c, d),
      distance(c, d) / Math.max(1, distance(a, b))
    );
    return;
  }
  viewport.scrollLeft += a.x - c.x;
  viewport.scrollTop += a.y - c.y;
}

export function bindWordNavigation(
  viewport: HTMLElement,
  board: HTMLElement,
  changed: (custom: boolean) => void
) {
  const { zoom, reset } = createBoardZoom(viewport, board, changed);
  const stop = bindWordPointers(viewport, () => ({
    allowPinch: true,
    move: (previous, current) => panOrPinch(viewport, zoom, previous, current),
  }));
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const anchor = { x: e.clientX, y: e.clientY };
    zoom(
      anchor,
      anchor,
      Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) / 200)
    );
  };
  viewport.addEventListener('wheel', wheel, { passive: false });
  return {
    reset,
    dispose() {
      stop();
      viewport.removeEventListener('wheel', wheel);
    },
  };
}

/** Switch between the whole board and precise scrollable cells, keeping navigation guidance visible. */
export function WordTileViewControls(props: {
  enlarged: boolean;
  onChange: (enlarged: boolean) => void;
}): JSX.Element {
  return (
    <>
      <StackHorizontal gap="xs" wrap dataSet={{ 'view-controls': 'true' }}>
        <Button
          title={props.enlarged ? t`Fit` : t`Fit board`}
          aria-label={t`Fit board`}
          icon={Minimize2Icon}
          size="sm"
          intent="neutral"
          variant={props.enlarged ? 'ghost' : 'solid'}
          aria-pressed={!props.enlarged}
          onClick={() => props.onChange(false)}
        />
        <Button
          title={props.enlarged ? t`Enlarge` : t`Enlarge board`}
          aria-label={t`Enlarge board`}
          icon={Maximize2Icon}
          size="sm"
          intent="neutral"
          variant={props.enlarged ? 'solid' : 'ghost'}
          aria-pressed={props.enlarged}
          onClick={() => props.onChange(true)}
        />
      </StackHorizontal>
    </>
  );
}

export type Contact = { x: number; y: number };
type Contacts = ReadonlyMap<number, Contact>;

type Interaction = {
  move: (previous: Contacts, current: Contacts) => void;
  release?: (point: Contact) => void;
  cancel?: () => void;
  allowPinch: boolean;
};

const point = (e: PointerEvent): Contact => ({ x: e.clientX, y: e.clientY });

type ContactState = {
  readonly contacts: Map<number, Contact>;
  readonly consumed: Set<number>;
  active: Interaction | undefined;
  origin: Contact;
  moved: boolean;
};

function insideHost(host: HTMLElement, target: EventTarget | null): boolean {
  return target instanceof Node && host.contains(target);
}

function cancelContacts(state: ContactState): void {
  for (const id of state.contacts.keys()) state.consumed.add(id);
  state.active?.cancel?.();
  state.active = undefined;
}

function beginGesture(
  host: HTMLElement,
  state: ContactState,
  start: (event: PointerEvent) => Interaction | undefined,
  e: PointerEvent
): boolean {
  if (!e.isPrimary || e.button !== 0 || !insideHost(host, e.target))
    return false;
  state.active = start(e);
  if (!state.active) return false;
  state.origin = point(e);
  state.moved = false;
  return true;
}

function joinGesture(host: HTMLElement, state: ContactState, e: PointerEvent) {
  state.moved = true;
  if (
    !state.active?.allowPinch ||
    state.contacts.size >= 2 ||
    !insideHost(host, e.target)
  )
    cancelContacts(state);
}

function pointerDownOn(
  host: HTMLElement,
  state: ContactState,
  start: (event: PointerEvent) => Interaction | undefined,
  e: PointerEvent
): void {
  state.consumed.delete(e.pointerId);
  if (!state.active && state.contacts.size === 0) {
    if (!beginGesture(host, state, start, e)) return;
  } else joinGesture(host, state, e);
  if (state.active && e.target instanceof Element && e.isTrusted)
    e.target.setPointerCapture(e.pointerId);
  state.contacts.set(e.pointerId, point(e));
  if (state.moved)
    for (const id of state.contacts.keys()) state.consumed.add(id);
}

function pointerMoveOn(state: ContactState, e: PointerEvent): void {
  if (!state.contacts.has(e.pointerId) || !state.active) return;
  const next = point(e);
  if (
    !state.moved &&
    Math.hypot(next.x - state.origin.x, next.y - state.origin.y) < 6
  )
    return;
  state.moved = true;
  state.consumed.add(e.pointerId);
  const previous = new Map(state.contacts);
  state.contacts.set(e.pointerId, next);
  state.active.move(previous, state.contacts);
}

function pointerEndOn(state: ContactState, e: PointerEvent): void {
  if (!state.contacts.has(e.pointerId)) return;
  if (e.type !== 'pointerup') cancelContacts(state);
  state.contacts.delete(e.pointerId);
  if (state.contacts.size === 0) {
    if (state.moved) state.active?.release?.(point(e));
    state.active = undefined;
  }
}

function wordContacts(
  host: HTMLElement,
  start: (event: PointerEvent) => Interaction | undefined
) {
  const state: ContactState = {
    contacts: new Map<number, Contact>(),
    consumed: new Set<number>(),
    active: undefined,
    origin: { x: 0, y: 0 },
    moved: false,
  };
  return {
    down: (e: PointerEvent) => pointerDownOn(host, state, start, e),
    move: (e: PointerEvent) => pointerMoveOn(state, e),
    end: (e: PointerEvent) => pointerEndOn(state, e),
    interrupt: () => {
      cancelContacts(state);
      state.contacts.clear();
    },
    consumed: state.consumed,
    touchMove: (e: TouchEvent) => {
      if (state.moved && state.contacts.size > 0 && e.cancelable)
        e.preventDefault();
    },
  };
}

export function bindWordPointers(
  host: HTMLElement,
  start: (event: PointerEvent) => Interaction | undefined
): () => void {
  const { down, move, end, interrupt, consumed, touchMove } = wordContacts(
    host,
    start
  );
  const doc = host.ownerDocument;
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  host.addEventListener('touchmove', touchMove, {
    passive: false,
    signal: abort.signal,
  });
  doc.addEventListener('pointerdown', down, options);
  doc.addEventListener('pointermove', move, options);
  doc.addEventListener('pointerup', end, options);
  doc.addEventListener('pointercancel', end, options);
  doc.addEventListener('lostpointercapture', end, options);
  doc.addEventListener(
    'click',
    (e) => {
      if (e.detail === 0 || !consumed.has(e.pointerId)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    options
  );
  doc.defaultView?.addEventListener('blur', interrupt, {
    signal: abort.signal,
  });
  doc.addEventListener(
    'visibilitychange',
    () => {
      if (doc.hidden) interrupt();
    },
    options
  );
  doc.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') interrupt();
    },
    options
  );
  return () => {
    interrupt();
    abort.abort();
  };
}
