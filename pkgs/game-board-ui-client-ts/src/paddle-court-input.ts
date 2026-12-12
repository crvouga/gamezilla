import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/solid/primitive';

import { createRenderEffect, onSettled, untrack } from 'solid-js';

import {
  type CourtGeometry,
  type Grip,
  gripAt,
  moved,
} from './paddle-court/contact';
export type CourtSide = 'first' | 'second';
export type CourtControls = {
  readonly controlled: readonly CourtSide[];
  readonly enabled: boolean;
  readonly onDirection: (side: CourtSide, direction: -1 | 0 | 1) => void;
  readonly onServe?: (() => void) | undefined;
  readonly onTarget: (side: CourtSide, target: number, anchor?: number) => void;
  readonly onRelease: () => void;
};

type CourtHold = {
  court: HTMLElement | undefined;
  serve?: { id: number; x: number; y: number; valid: boolean } | undefined;
};

type CourtPointer = PointerEvent & { currentTarget: HTMLDivElement };

function reportTarget(
  props: CourtControls,
  event: PointerEvent,
  rect: DOMRect,
  grip: Grip
): void {
  if (rect.height > 0)
    props.onTarget(
      grip.side,
      Math.max(
        0,
        Math.min(
          1,
          (event.clientY - rect.top - (grip.grabbed?.offset ?? 0)) / rect.height
        )
      ),
      grip.grabbed?.anchor
    );
}

function pointerSide(
  controlled: readonly CourtSide[],
  event: PointerEvent,
  rect: DOMRect
): CourtSide {
  if (controlled.length === 1) return controlled[0] ?? 'first';
  return event.clientX - rect.left < rect.width / 2 ? 'first' : 'second';
}

function beginServe(
  event: CourtPointer,
  hold: CourtHold,
  count: number,
  props: CourtControls
) {
  const element = event.currentTarget;
  if (hold.serve) hold.serve.valid = false;
  if (event.target instanceof Element && event.target.closest('[data-serve]')) {
    if (!count && !hold.serve && props.onServe) {
      element.setAttribute('data-serving', 'true');
      hold.court = element;
      hold.serve = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        valid: true,
      };
      element.setPointerCapture(event.pointerId);
      element.focus({ preventScroll: true });
      event.preventDefault();
    }
    return true;
  }
  return false;
}

function pointerDown(
  props: CourtControls & CourtGeometry,
  pointers: Map<number, Grip>,
  hold: CourtHold,
  event: CourtPointer
): void {
  if (
    !props.enabled ||
    props.controlled.length === 0 ||
    (event.pointerType === 'mouse' && event.button !== 0)
  )
    return;
  const element = event.currentTarget;
  if (beginServe(event, hold, pointers.size, props)) return;
  const rect = element.getBoundingClientRect();
  const side = pointerSide(props.controlled, event, rect);
  if ([...pointers.values()].some((p) => p.side === side)) return;
  const grip = gripAt(props, side, event, rect);
  pointers.set(event.pointerId, grip);
  hold.court = element;
  element.setAttribute(`data-held-${side}`, 'true');
  element.setPointerCapture(event.pointerId);
  element.focus({ preventScroll: true });
  reportTarget(props, event, rect, grip);
}

function endServe(hold: CourtHold, event: PointerEvent, props: CourtControls) {
  const tap = hold.serve;
  if (tap?.id === event.pointerId) {
    hold.serve = undefined;
    hold.court?.removeAttribute('data-serving');
    if (
      event.type === 'pointerup' &&
      tap.valid &&
      !moved(tap, event) &&
      props.enabled
    )
      props.onServe?.();
    return true;
  }
  return false;
}
function pointerUp(
  props: CourtControls,
  pointers: Map<number, Grip>,
  hold: CourtHold,
  event: PointerEvent
): void {
  if (endServe(hold, event, props)) return;
  const grip = pointers.get(event.pointerId);
  pointers.delete(event.pointerId);
  if (!grip) return;
  const { side } = grip;
  hold.court?.setAttribute(`data-held-${side}`, 'false');
  if (pointers.size === 0) hold.court = undefined;
  if (
    event.type !== 'pointerup' ||
    grip.dragged ||
    grip.grabbed ||
    moved(grip, event)
  )
    props.onDirection(side, 0);
}

export function paddleCourtInput(props: CourtControls & CourtGeometry) {
  const pointers = new Map<number, Grip>();
  const hold: CourtHold = { court: undefined };
  const keyboard = paddleCourtKeyboard(props);
  const release = (sides: readonly CourtSide[] = props.controlled) => {
    for (const side of sides) props.onDirection(side, 0);
    for (const { side } of pointers.values())
      hold.court?.setAttribute(`data-held-${side}`, 'false');
    pointers.clear();
    hold.court?.removeAttribute('data-serving');
    hold.serve = undefined;
    hold.court = undefined;
    keyboard.release();
    props.onRelease();
  };

  return {
    keyDown: (event: KeyboardEvent) => keyboard.key(event, true),
    keyUp: (event: KeyboardEvent) => keyboard.key(event, false),
    release,
    pointerDown: (event: CourtPointer) =>
      pointerDown(props, pointers, hold, event),
    pointerMove: (event: CourtPointer) => {
      if (hold.serve?.id === event.pointerId && moved(hold.serve, event))
        hold.serve.valid = false;
      const grip = pointers.get(event.pointerId);
      if (grip) grip.dragged ||= moved(grip, event);
      if (grip && props.enabled)
        reportTarget(
          props,
          event,
          event.currentTarget.getBoundingClientRect(),
          grip
        );
    },
    pointerUp: (event: PointerEvent) => pointerUp(props, pointers, hold, event),
  };
}

function isPlainKey(event: KeyboardEvent): boolean {
  return (
    event.target === event.currentTarget &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

function keyDirection(
  pressed: ReadonlySet<string>,
  side: CourtSide,
  soloCourt: boolean
): -1 | 0 | 1 {
  const arrows = side === 'second' || soloCourt;
  const above =
    (side === 'first' && pressed.has('w')) ||
    (arrows && pressed.has('arrowup'));
  const below =
    (side === 'first' && pressed.has('s')) ||
    (arrows && pressed.has('arrowdown'));
  if (above === below) return 0;
  return above ? -1 : 1;
}

function paddleCourtKeyboard(props: CourtControls) {
  const pressed = new Set<string>();
  const serveKey = (event: KeyboardEvent) => {
    if (event.key !== ' ' || !props.onServe) return false;
    event.preventDefault();
    if (!event.repeat) props.onServe();
    return true;
  };
  const key = (event: KeyboardEvent, down: boolean) => {
    const name = event.key.toLowerCase();
    if (!props.enabled || (!isPlainKey(event) && (down || !pressed.has(name))))
      return;
    if (down && serveKey(event)) return;
    const side = keySide(name, props.controlled);
    if (side === undefined || !props.controlled.includes(side)) return;
    event.preventDefault();
    if (down) pressed.add(name);
    else pressed.delete(name);
    props.onDirection(
      side,
      keyDirection(pressed, side, props.controlled.length === 1)
    );
  };
  return { key, release: () => pressed.clear() };
}

function keySide(
  name: string,
  controlled: readonly CourtSide[]
): CourtSide | undefined {
  if (name === 'w' || name === 's') return 'first';
  if (name === 'arrowup' || name === 'arrowdown')
    return controlled.length === 1 ? controlled[0] : 'second';
  return undefined;
}

type PaddleActions = Pick<
  CourtControls,
  'controlled' | 'enabled' | 'onDirection' | 'onTarget'
>;

function requirePaddle(options: PaddleActions, side: unknown): CourtSide {
  if (
    !options.enabled ||
    (side !== 'first' && side !== 'second') ||
    !options.controlled.includes(side)
  )
    throw new Error('Choose a paddle controlled by this device.');
  return side;
}

const courtState = (options: PaddleActions) => ({
  disabled: !options.enabled || options.controlled.length === 0,
});

const court = definePrimitive({
  name: 'paddle-court',
  options: {
    controlled: 'value',
    enabled: 'boolean',
    onDirection: 'callback',
    onTarget: 'callback',
  },
  state: courtState,
  sync: courtState,
  api: (context) => ({
    paddles: () =>
      context
        .options()
        .controlled.map((side) => ({ value: side, label: side })),
    moveUp(side: unknown) {
      const options = context.options();
      options.onDirection(requirePaddle(options, side), -1);
    },
    moveDown(side: unknown) {
      const options = context.options();
      options.onDirection(requirePaddle(options, side), 1);
    },
    stop(side: unknown) {
      const options = context.options();
      options.onDirection(requirePaddle(options, side), 0);
    },
    setTargetFraction(side: unknown, fraction: unknown) {
      const options = context.options();
      if (
        typeof fraction !== 'number' ||
        !Number.isFinite(fraction) ||
        fraction < 0 ||
        fraction > 1
      )
        throw new Error('Choose a position from 0 (top) to 1 (bottom).');
      options.onTarget(requirePaddle(options, side), fraction);
    },
  }),
  agent: {
    actions: ['moveUp', 'moveDown', 'stop', 'setTargetFraction'],
    items: (api) => api.paddles(),
  },
  slots: (slot) => ({ root: slot({}) }),
});

export const { Root: CourtSurface } = createParts(court, { root: 'div' });

const PADDLE_KEYS = new Set(['arrowup', 'arrowdown', 'w', 's']);

function isPageTarget(target: EventTarget | null): boolean {
  return target === document.body || target === document.documentElement;
}

function forwardsToCourt(event: KeyboardEvent, props: CourtControls): boolean {
  const name = event.key.toLowerCase();
  const firstKey = name === 'w' || name === 's';
  return (
    props.enabled &&
    props.controlled.length > 0 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    isPageTarget(event.target) &&
    PADDLE_KEYS.has(name) &&
    !(firstKey && !props.controlled.includes('first'))
  );
}

export function useCourtInputLifecycle(
  props: CourtControls,
  release: (sides?: readonly CourtSide[]) => void,
  court: () => HTMLElement | undefined
): void {
  createRenderEffect(
    () => ({ enabled: props.enabled, sides: [...props.controlled] }),
    (next, previous) => {
      if (
        previous?.enabled === true &&
        (!next.enabled || previous.sides.join() !== next.sides.join())
      )
        untrack(() => release(previous.sides));
    }
  );
  onSettled(() => {
    const blur = () => release();
    const visibility = () => {
      if (document.visibilityState === 'hidden') release();
    };
    const enter = (event: KeyboardEvent) => {
      const target = court();
      if (target === undefined || !forwardsToCourt(event, props)) return;
      event.preventDefault();
      target.focus();
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: event.key, bubbles: true })
      );
    };
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', enter);
    return () => {
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('keydown', enter);
    };
  });
}
