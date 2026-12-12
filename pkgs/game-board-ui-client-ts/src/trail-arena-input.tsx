import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/solid/primitive';
import { createEffect, onCleanup } from 'solid-js';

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

type Navigation = {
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
  if (event.pointerType === 'mouse') event.preventDefault();
  element.focus({ preventScroll: true });
  element.setPointerCapture(event.pointerId);
  if (first) first.tap = false;
  const tap = !first && props.round !== undefined;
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
  if (first?.slot === slot) contacts.clear();
}

export function trailArenaInput(props: TrailArenaProps, nav: Navigation) {
  const contacts = new Map<number, Contact>();
  const cue = useUiCue();
  const clear = () => contacts.clear();
  let previous = '';
  createEffect(
    () => [sessionKey(props.enabled, props.riders), props.round].join(':'),
    (session) => {
      if (previous !== session) clear();
      previous = session;
    }
  );
  if (typeof window !== 'undefined') {
    window.addEventListener('blur', clear);
    onCleanup(() => window.removeEventListener('blur', clear));
  }
  const toggle = (rider: TrailRiderIndex) => {
    nav.select(nav.followed() === rider ? 'arena' : rider);
    cue('choose');
  };
  function pointerDown(event: BoardPointer) {
    if (
      event.button !== 0 ||
      contacts.size >= 2 ||
      (props.round === undefined && (!props.enabled || !controlledSlots(props)))
    )
      return;
    beginContact(props, contacts, event);
  }
  function pointerUp(event: BoardPointer) {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    contacts.delete(event.pointerId);
    updateTap(contact, event);
    if (event.type !== 'pointerup' || !contact.tap) return;
    if (contact.rider !== undefined) toggle(contact.rider);
    else if (
      props.enabled &&
      contact.direction &&
      event.pointerType !== 'mouse'
    )
      props.onDirection(contact.direction, contact.slot);
  }
  return {
    clear,
    toggle,
    pointerDown,
    pointerMove(event: BoardPointer) {
      const contact = contacts.get(event.pointerId);
      if (!contact) return;
      updateTap(contact, event);
      moveSwipe(props, contacts, event);
    },
    pointerUp,
    keyDown: (event: KeyboardEvent) => steerFromKey(props, event),
  };
}
