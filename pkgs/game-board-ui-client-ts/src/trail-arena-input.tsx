import { t } from '@lingui/core/macro';
import type {
  ArenaCamera,
  inspectionCamera,
} from '@pkgs/game-ui-client-ts/trail-arena-geometry';
import styles from '@pkgs/game-ui-client-ts/trail-arena-parts/trail-arena.module.css';
import type {
  TrailControls,
  TrailHeading,
  TrailRider,
  TrailRiderIndex,
  TrailSlot,
} from '@pkgs/game-ui-client-ts/trail-arena-types';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/solid/primitive';
import { createEffect, For, onCleanup, Show } from 'solid-js';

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

const SWIPE_DISTANCE = 24;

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

type Swipe = { slot: TrailSlot; x: number; y: number };

function sessionKey(enabled: boolean, riders: TrailControls['riders']): string {
  const controlled = riders
    .filter((rider) => rider.controlSlot !== null)
    .map((rider) => `${rider.index}:${rider.controlSlot}`)
    .join(',');
  return `${enabled}:${controlled}`;
}

/** Forgets every pointer swipe when the riders or their control change. */
function clearSwipesOnNewSession(
  props: TrailControls,
  swipes: Map<number, Swipe>
): void {
  let previousSession = '';
  createEffect(
    () => sessionKey(props.enabled, props.riders),
    (session) => {
      if (session !== previousSession) swipes.clear();
      previousSession = session;
    }
  );
}

function steerFromKey(props: TrailControls, event: KeyboardEvent): void {
  const slots = controlledSlots(props);
  if (
    !props.enabled ||
    slots === 0 ||
    event.target !== event.currentTarget ||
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

function startSwipe(
  props: TrailControls,
  swipes: Map<number, Swipe>,
  event: PointerEvent & { currentTarget: HTMLDivElement }
): void {
  if (
    event.target instanceof Element &&
    event.target.closest('[data-camera-controls]')
  )
    return;
  const slots = controlledSlots(props);
  if (
    !props.enabled ||
    slots === 0 ||
    (event.pointerType === 'mouse' && event.button !== 0)
  )
    return;
  const element = event.currentTarget;
  const rect = element.getBoundingClientRect();
  const left = event.clientX - rect.left < rect.width / 2;
  swipes.set(event.pointerId, {
    slot: slots >= 2 && left ? 1 : 0,
    x: event.clientX,
    y: event.clientY,
  });
  element.setPointerCapture(event.pointerId);
  element.focus();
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
  props.onDirection(heading, swipe.slot);
}

export function trailArenaInput(props: TrailControls) {
  const swipes = new Map<number, Swipe>();
  clearSwipesOnNewSession(props, swipes);
  return {
    keyDown: (event: KeyboardEvent) => steerFromKey(props, event),
    pointerDown: (event: PointerEvent & { currentTarget: HTMLDivElement }) =>
      startSwipe(props, swipes, event),
    pointerMove: (event: PointerEvent) => moveSwipe(props, swipes, event),
    pointerUp: (event: PointerEvent) => {
      swipes.delete(event.pointerId);
    },
  };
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

type InspectionProps = {
  drawing: () => SVGSVGElement;
  camera: ArenaCamera;
  controller: ReturnType<typeof inspectionCamera>;
};

function point(event: MouseEvent, rect: DOMRect) {
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
}

function inspectionKey(
  camera: ReturnType<typeof inspectionCamera>,
  event: KeyboardEvent
) {
  const actions: Record<string, () => void> = {
    '+': () => camera.scale(1.5),
    '=': () => camera.scale(1.5),
    '-': () => camera.scale(1 / 1.5),
    Home: camera.fit,
    Escape: camera.fit,
    ArrowLeft: () => camera.pan(-0.15, 0),
    ArrowRight: () => camera.pan(0.15, 0),
    ArrowUp: () => camera.pan(0, -0.15),
    ArrowDown: () => camera.pan(0, 0.15),
  };
  const action = actions[event.key];
  if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  action();
}

/** Ctrl and pinch zoom about the pointer; other wheel motion pans. */
function zoomOrPanOnWheel(props: InspectionProps, event: WheelEvent): void {
  if (!event.ctrlKey && props.camera.zoom === 1) return;
  event.preventDefault();
  const rect = props.drawing().getBoundingClientRect();
  const unit =
    event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
  const anchor = point(event, rect);
  if (event.ctrlKey)
    props.controller.move(
      anchor,
      anchor,
      Math.exp((-event.deltaY * unit) / 220)
    );
  else
    props.controller.pan(
      (event.deltaX * unit) / rect.width,
      (event.deltaY * unit) / rect.height
    );
}

type InspectionPointer = PointerEvent & { currentTarget: HTMLDivElement };

function pressInspection(props: InspectionProps, event: InspectionPointer) {
  if (event.button !== 0) return;
  event.currentTarget.focus({ preventScroll: true });
  event.currentTarget.setPointerCapture(event.pointerId);
  props.controller.start(
    event.pointerId,
    point(event, props.drawing().getBoundingClientRect())
  );
}

function dragInspection(props: InspectionProps, event: InspectionPointer) {
  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
  const rect = props.drawing().getBoundingClientRect();
  props.controller.drag(
    event.pointerId,
    point(event, rect),
    rect.width / rect.height
  );
}

/** Only mounted for watchers. Its captured contacts never enter a riding session. */
export function ArenaInspection(props: InspectionProps) {
  const camera = () => props.controller;
  let surface: HTMLElement | undefined;
  const wheel = (event: WheelEvent) => zoomOrPanOnWheel(props, event);
  onCleanup(() => {
    surface?.removeEventListener('wheel', wheel);
    window.removeEventListener('blur', camera().clear);
    camera().fit();
  });
  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        class={styles['inspectionViewport']}
        role="application"
        aria-label={t`Inspect arena. Pinch to zoom, then drag to pan. Use plus or minus to zoom, arrow keys to pan, and Home to fit.`}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabindex={0}
        ref={(element) => {
          surface = element;
          element.addEventListener('wheel', wheel, { passive: false });
          window.addEventListener('blur', camera().clear);
        }}
        onKeyDown={(event) => inspectionKey(camera(), event)}
        onBlur={() => camera().clear()}
        onPointerDown={(event) => pressInspection(props, event)}
        onPointerMove={(event) => dragInspection(props, event)}
        onPointerUp={(event) => camera().end(event.pointerId)}
        onLostPointerCapture={(event) => camera().end(event.pointerId)}
        onPointerCancel={() => camera().clear()}
      />
    </>
  );
}

/** Native picker stays within the board and leaves the drawing free for steering. */
export function RiderCameraPicker(props: {
  riders: readonly TrailRider[];
  selected: string;
  inspectable: boolean;
  choose: (target: TrailRiderIndex | 'arena' | 'free') => void;
}) {
  const cue = useUiCue();
  return (
    <select
      class={styles['cameraPicker']}
      data-camera-controls=""
      aria-label={t`Arena camera`}
      value={props.selected}
      onChange={(event) => {
        cue('choose');
        const value = event.currentTarget.value;
        const rider = props.riders.find((r) => String(r.index) === value);
        props.choose(rider?.index ?? (value === 'free' ? 'free' : 'arena'));
      }}
    >
      <option value="arena">{t`Full arena`}</option>
      <For keyed={false} each={props.riders}>
        {(read) => (
          <option value={String(read().index)}>
            {read().alive
              ? read().controlSlot === null
                ? t`Follow ${read().label}`
                : t`Follow ${read().label} (you)`
              : t`Follow ${read().label} (out)`}
          </option>
        )}
      </For>
      <Show when={props.inspectable}>
        <option value="free">{t`Inspect freely`}</option>
      </Show>
    </select>
  );
}
