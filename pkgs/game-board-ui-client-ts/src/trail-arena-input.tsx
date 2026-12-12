import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/solid/primitive';
import { createEffect, onCleanup, untrack } from 'solid-js';
import type { ArenaCamera, inspectionCamera } from './trail-arena/geometry';

import type {
  TrailArenaProps,
  TrailControls,
  TrailHeading,
  TrailRiderIndex,
  TrailSlot,
} from './trail-arena/types';

const ARROWS: Readonly<Record<string, TrailHeading>> = {
  arrowup: 'up',
  arrowright: 'right',
  arrowdown: 'down',
  arrowleft: 'left',
};

const LETTERS: Readonly<Record<string, TrailHeading>> = {
  w: 'up',
  d: 'right',
  s: 'down',
  a: 'left',
  keyw: 'up',
  keyd: 'right',
  keys: 'down',
  keya: 'left',
};

const SWIPE_DISTANCE = 16;

export function controlledSlots(controls: TrailControls): number {
  let count = 0;
  for (const rider of controls.riders) if (rider.controlSlot !== null) count++;
  return Math.min(count, 2);
}

function keyIntent(
  event: KeyboardEvent,
  slots: number
): { heading: TrailHeading; slot: TrailSlot } | undefined {
  const name = event.key.toLowerCase();
  const arrow = ARROWS[name];
  if (arrow !== undefined) return { heading: arrow, slot: 0 };
  const letter = LETTERS[name] ?? LETTERS[event.code.toLowerCase()];
  if (letter === undefined) return undefined;
  return { heading: letter, slot: slots >= 2 ? 1 : 0 };
}

function swipeHeading(dx: number, dy: number): TrailHeading | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_DISTANCE) return undefined;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

type Swipe = { slot: TrailSlot; x: number; y: number; last?: TrailHeading };

function sessionKey(enabled: boolean, riders: TrailControls['riders']): string {
  const controlled = riders
    .filter((rider) => rider.controlSlot !== null)
    .map((rider) => `${rider.index}:${rider.controlSlot}`)
    .join(',');
  return `${enabled}:${controlled}`;
}

function steerFromKey(props: TrailControls, event: KeyboardEvent): void {
  const slots = controlledSlots(props);
  if (
    !props.enabled ||
    slots === 0 ||
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  )
    return;
  const intent = keyIntent(event, slots);
  if (intent === undefined) return;
  event.preventDefault();
  if (!event.repeat) props.onDirection(intent.heading, intent.slot);
}

function moveSwipe(
  props: TrailControls,
  swipes: Map<number, Swipe>,
  event: PointerEvent
): void {
  const swipe = swipes.get(event.pointerId);
  if (swipe === undefined || !props.enabled) return;
  const heading = swipeHeading(
    event.clientX - swipe.x,
    event.clientY - swipe.y
  );
  if (heading === undefined) return;
  swipe.x = event.clientX;
  swipe.y = event.clientY;
  if (swipe.last === heading) return;
  swipe.last = heading;
  props.onDirection(heading, swipe.slot);
}

function steeringChoices(options: TrailControls) {
  return options.riders.flatMap((rider) => {
    const slot = rider.controlSlot;
    if (slot === null || !rider.alive || !options.enabled) return [];
    return Object.values(ARROWS).map((heading) => ({
      value: `${rider.index}-${heading}`,
      label: `${rider.label} ${heading}`,
      heading,
      slot,
    }));
  });
}

const arenaState = (options: TrailControls) => ({
  disabled:
    !options.enabled ||
    !options.riders.some((rider) => rider.controlSlot !== null && rider.alive),
});

const arena = definePrimitive({
  name: 'trail-arena',
  options: { riders: 'value', enabled: 'boolean', onDirection: 'callback' },
  state: arenaState,
  sync: arenaState,
  api: (context) => ({
    choices: () => steeringChoices(context.options()),
    steer(choice: unknown) {
      const options = context.options();
      const turn = steeringChoices(options).find(
        ({ value, label }) => choice === value || choice === label
      );
      if (!turn) throw new Error('Choose an available rider and direction.');
      options.onDirection(turn.heading, turn.slot);
    },
  }),
  agent: { actions: ['steer'], items: (api) => api.choices(), closed: true },
  slots: (slot) => ({ root: slot({}) }),
});

export const { Root: ArenaSurface } = createParts(arena, { root: 'div' });

function point(event: MouseEvent, rect: DOMRect) {
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
}

type Navigation = {
  controller: ReturnType<typeof inspectionCamera>;
  view: () => ArenaCamera;
  followed: () => TrailRiderIndex | undefined;
  select: (target: TrailRiderIndex | 'arena') => void;
};

type Contact = Swipe & {
  startX: number;
  startY: number;
  time: number;
  tap: boolean;
  rider: TrailRiderIndex | undefined;
  direction: TrailHeading | undefined;
};

type BoardPointer = PointerEvent & { currentTarget: HTMLDivElement };

function targetAt(
  event: BoardPointer,
  props: TrailArenaProps,
  slot: TrailSlot
) {
  let rider: TrailRiderIndex | undefined;
  let direction: TrailHeading | undefined;
  let best = Infinity;
  for (const item of props.riders) {
    const head = event.currentTarget.querySelector(
      `[data-heading][data-rider="${item.index}"]`
    );
    if (!head) continue;
    if (event.target instanceof Element && head.contains(event.target))
      return { rider: item.index, direction: undefined };
    const box = head.getBoundingClientRect();
    if (!box.width) continue;
    const dx = event.clientX - box.left - box.width / 2;
    const dy = event.clientY - box.top - box.height / 2;
    const distance = Math.hypot(dx, dy);
    if (distance < best && Math.max(Math.abs(dx), Math.abs(dy)) <= 22) {
      best = distance;
      rider = item.index;
    }
    if (item.alive && item.controlSlot === slot)
      direction = swipeHeading(dx, dy);
  }
  return { rider, direction };
}

function cameraActions(nav: Navigation) {
  const cue = useUiCue();
  const fit = () => {
    nav.select('arena');
    nav.controller.fit();
  };
  const toggle = (rider: TrailRiderIndex) => {
    const followed = nav.followed();
    fit();
    if (rider !== followed) nav.select(rider);
    cue('choose');
  };
  const release = () => {
    if (nav.followed() === undefined) return;
    nav.controller.adopt(nav.view());
    nav.select('arena');
  };
  return { fit, toggle, release };
}

function cameraKey(
  event: KeyboardEvent,
  nav: Navigation,
  actions: ReturnType<typeof cameraActions>,
  steering: boolean
) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented)
    return;
  const camera = nav.controller;
  const keys: Record<string, () => void> = {
    '+': () => camera.scale(1.5),
    '=': () => camera.scale(1.5),
    '-': () => camera.scale(1 / 1.5),
    Home: actions.fit,
    Escape: actions.fit,
    ArrowLeft: () => camera.pan(-0.15, 0),
    ArrowRight: () => camera.pan(0.15, 0),
    ArrowUp: () => camera.pan(0, -0.15),
    ArrowDown: () => camera.pan(0, 0.15),
  };
  if (steering && !event.shiftKey && event.key.startsWith('Arrow')) return;
  const action = Object.hasOwn(keys, event.key) ? keys[event.key] : undefined;
  if (!action) return;
  event.preventDefault();
  actions.release();
  action();
}

function wheelUnit(event: WheelEvent, rect: DOMRect) {
  return event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
}
function skipWheel(event: WheelEvent) {
  return event.metaKey || event.altKey || (!event.deltaY && !event.deltaX);
}
function bindWheel(
  svg: SVGSVGElement,
  nav: Navigation,
  actions: ReturnType<typeof cameraActions>
) {
  const wheel = (event: WheelEvent) => {
    if (skipWheel(event)) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const unit = wheelUnit(event, rect);
    const anchor = point(event, rect);
    const pan =
      event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (nav.view().zoom === 1 && (pan || event.deltaY > 0)) return;
    event.preventDefault();
    actions.release();
    if (pan)
      nav.controller.pan(
        (event.deltaX * unit) / rect.width,
        (event.deltaY * unit) / rect.height
      );
    else
      nav.controller.move(
        anchor,
        anchor,
        Math.exp((-event.deltaY * unit) / 260)
      );
  };
  svg.addEventListener('wheel', wheel, { passive: false });
  return () => svg.removeEventListener('wheel', wheel);
}

function updateTap(contact: Contact, event: PointerEvent) {
  if (
    Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) >
      8 ||
    event.timeStamp - contact.time > 350
  )
    contact.tap = false;
}

function beginContact(
  props: TrailArenaProps,
  contacts: Map<number, Contact>,
  event: BoardPointer
) {
  const element = event.currentTarget;
  const rect = element.getBoundingClientRect();
  const x = event.clientX,
    y = event.clientY;
  const slot =
    controlledSlots(props) > 1 && x - rect.left < rect.width / 2 ? 1 : 0;
  const [first] = contacts.values();
  event.preventDefault();
  element.focus({ preventScroll: true });
  element.setPointerCapture(event.pointerId);
  if (first) first.tap = false;
  const tap = !first && props.round !== undefined && !event.shiftKey;
  contacts.set(event.pointerId, {
    slot,
    x,
    y,
    startX: x,
    startY: y,
    time: event.timeStamp,
    tap,
    ...targetAt(event, props, slot),
  });
  return first?.slot === slot;
}
type Context = {
  props: TrailArenaProps;
  nav: Navigation;
  actions: ReturnType<typeof cameraActions>;
};
function tapBoard(
  event: BoardPointer,
  contact: Contact,
  { props, nav, actions }: Context,
  drawing: SVGSVGElement
) {
  if (contact.rider !== undefined) actions.toggle(contact.rider);
  else if (props.enabled && controlledSlots(props) > 0) {
    if (contact.direction) props.onDirection(contact.direction, contact.slot);
  } else if (nav.view().zoom > 1) actions.fit();
  else {
    const anchor = point(event, drawing.getBoundingClientRect());
    nav.controller.move(anchor, anchor, 2);
  }
}
function bindDrawing(
  { props, nav, actions }: Context,
  clear: () => void,
  setDrawing: (svg: SVGSVGElement) => void
) {
  let releaseWheel: (() => void) | undefined;
  onCleanup(() => {
    releaseWheel?.();
    window.removeEventListener('blur', clear);
  });
  return (svg: SVGSVGElement) => {
    setDrawing(svg);
    if (untrack(() => props.round) !== undefined)
      releaseWheel = bindWheel(svg, nav, actions);
    window.addEventListener('blur', clear);
  };
}
function moveContact(
  event: BoardPointer,
  { props, nav, actions }: Context,
  contacts: Map<number, Contact>,
  inspect: SVGSVGElement | undefined
) {
  const contact = contacts.get(event.pointerId);
  if (!contact) return;
  updateTap(contact, event);
  if (!inspect) {
    moveSwipe(props, contacts, event);
    return;
  }
  if (contact.tap) return;
  const rect = inspect.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  actions.release();
  nav.controller.drag(
    event.pointerId,
    point(event, rect),
    rect.width / rect.height
  );
}
function resetSession(
  props: TrailArenaProps,
  nav: Navigation,
  clear: () => void
) {
  let previous = '';
  createEffect(
    () => [sessionKey(props.enabled, props.riders), props.round].join(':'),
    (session) => {
      if (previous === session) return;
      previous = session;
      clear();
      nav.controller.fit();
    }
  );
}
export function trailArenaInput(props: TrailArenaProps, nav: Navigation) {
  const contacts = new Map<number, Contact>();
  const actions = cameraActions(nav);
  const context = { props, nav, actions };
  const steering = () => props.enabled && controlledSlots(props) > 0;
  let drawing: SVGSVGElement;
  let inspecting = false;
  function clear() {
    contacts.clear();
    nav.controller.clear();
    inspecting = false;
  }
  resetSession(props, nav, clear);
  const bind = bindDrawing(context, clear, (svg) => {
    drawing = svg;
  });
  function pointerDown(event: BoardPointer) {
    if (
      event.button !== 0 ||
      contacts.size >= 2 ||
      (!steering() && props.round === undefined)
    )
      return;
    const pinch = beginContact(props, contacts, event);
    if (props.round === undefined) return;
    nav.controller.start(
      event.pointerId,
      point(event, drawing.getBoundingClientRect())
    );
    if (!steering() || event.shiftKey || pinch) inspecting = true;
  }
  function pointerUp(event: BoardPointer) {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    contacts.delete(event.pointerId);
    nav.controller.end(event.pointerId);
    if (!contacts.size) inspecting = false;
    updateTap(contact, event);
    if (event.type !== 'pointerup' || !contact.tap) return;
    tapBoard(event, contact, context, drawing);
  }
  return {
    clear,
    bind,
    toggle: actions.toggle,
    pointerDown,
    pointerMove(event: BoardPointer) {
      moveContact(event, context, contacts, inspecting ? drawing : undefined);
    },
    pointerUp,
    keyDown(event: KeyboardEvent) {
      if (props.round !== undefined) cameraKey(event, nav, actions, steering());
      steerFromKey(props, event);
    },
  };
}
