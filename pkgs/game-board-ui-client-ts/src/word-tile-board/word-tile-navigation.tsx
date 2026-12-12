export type Contact = { x: number; y: number };
type Interaction = {
  tap?: (point: Contact) => void;
  move: (point: Contact) => void;
  release: (point: Contact) => void;
  cancel: () => void;
};

const point = (e: PointerEvent): Contact => ({ x: e.clientX, y: e.clientY });

type ContactState = {
  readonly contacts: Set<number>;
  readonly consumed: Set<number>;
  active: Interaction | undefined;
  origin: Contact;
  moved: boolean;
};

function insideHost(host: HTMLElement, target: EventTarget | null): boolean {
  return target instanceof Node && host.contains(target);
}

function cancelContacts(state: ContactState): void {
  for (const id of state.contacts) state.consumed.add(id);
  state.active?.cancel();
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

function pointerDownOn(
  host: HTMLElement,
  state: ContactState,
  start: (event: PointerEvent) => Interaction | undefined,
  e: PointerEvent
): void {
  if (state.contacts.size === 0) state.consumed.clear();
  state.consumed.delete(e.pointerId);
  if (!state.active && state.contacts.size === 0) {
    if (!beginGesture(host, state, start, e)) return;
  } else {
    state.moved = true;
    cancelContacts(state);
  }
  if (state.active && e.target instanceof Element && e.isTrusted)
    e.target.setPointerCapture(e.pointerId);
  state.contacts.add(e.pointerId);
  if (state.moved) for (const id of state.contacts) state.consumed.add(id);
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
  state.active.move(next);
}

function pointerEndOn(state: ContactState, e: PointerEvent): void {
  if (!state.contacts.has(e.pointerId)) return;
  if (e.type !== 'pointerup') cancelContacts(state);
  state.contacts.delete(e.pointerId);
  if (state.contacts.size === 0) {
    if (state.moved) state.active?.release(point(e));
    else if (e.pointerType === 'touch' && state.active?.tap) {
      state.consumed.add(e.pointerId);
      state.active.tap(point(e));
    }
    state.active = undefined;
  }
}

function wordContacts(
  host: HTMLElement,
  start: (event: PointerEvent) => Interaction | undefined
) {
  const state: ContactState = {
    contacts: new Set<number>(),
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
  };
}

export function bindWordPointers(
  host: HTMLElement,
  start: (event: PointerEvent) => Interaction | undefined
): () => void {
  const { down, move, end, interrupt, consumed } = wordContacts(host, start);
  const doc = host.ownerDocument;
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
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
