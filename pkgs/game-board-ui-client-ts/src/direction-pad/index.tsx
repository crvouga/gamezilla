import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { KeyHints } from '@pkgs/ui-root-client-ts/key-hints';
import { useHoverCapable } from '@pkgs/ui-root-client-ts/media-query';
import {
  useKeyMapShortcuts,
  useShortcutHintsVisible,
} from '@pkgs/ui-root-client-ts/use-document-shortcuts';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { type Accessor, createSignal, For, onCleanup, Show } from 'solid-js';
import styles from './direction-pad.module.css';

export type DirectionPadHeading = 'up' | 'right' | 'down' | 'left';

export type DirectionPadProps = {
  /** Accessible name of each button. */
  readonly labels: {
    readonly up: string;
    readonly right: string;
    readonly down: string;
    readonly left: string;
  };
  readonly disabled: boolean;
  /** `repeated` is true for the steps a held press adds after its first. */
  readonly onDirection: (
    heading: DirectionPadHeading,
    repeated: boolean
  ) => void;
  /** The group's `data-testid`; each button is `${testId}-<heading>`. */
  readonly testId: string;
  /**
   * `lg` (default): 64px buttons, for steering in real time. `md`: 48px
   * buttons, for stepping a turn at a time beside other controls. `sm`:
   * 44px buttons, a thumb's pad that fits under a phone's board with the
   * board in view (still a full touch target). `xl`: fills the width it is
   * given up to 272px, its buttons square and up to 85px, for a thumb that
   * steers all game without looking down.
   */
  readonly size?: 'sm' | 'md' | 'lg' | 'xl' | undefined;
  /**
   * Holding a button steps again every 150ms after a 360ms hold, on the
   * injected timers; the first step still lands on the press.
   */
  readonly repeat?: boolean | undefined;
  /**
   * The word beside the keyboard's keys (`Move`). Names the arrow keys and
   * W A S D under the pad on a device with a mouse or trackpad, and shows
   * nothing on a touch-only device.
   */
  readonly keyHintLabel?: string | undefined;
  /**
   * Colocated keycap shown inside each directional button on keyboard-capable
   * devices (for example `{ up: 'W', left: 'A', down: 'S', right: 'D' }`).
   */
  readonly keyHints?:
    | Partial<Readonly<Record<DirectionPadHeading, string>>>
    | undefined;
  /**
   * Directions currently activated from the keyboard, keeping their respective
   * buttons in the active pressed state.
   */
  readonly activeHeadings?: ReadonlySet<DirectionPadHeading> | undefined;
  /**
   * `cross` (default): up over left and right beside an empty centre, down
   * below. `arrows`: the keyboard's arrow keys, up over left, down and
   * right, a row shorter, so a phone's board keeps more of the screen.
   */
  readonly layout?: 'cross' | 'arrows' | undefined;
  /**
   * The pad keeps its place but shows and offers nothing (a rider that
   * cannot steer now: crashed, between rounds, away), so what lies around
   * it never moves. Its buttons are disabled and hidden from assistive
   * technology.
   */
  readonly concealed?: boolean | undefined;
};

export const HOLD_DELAY_MS = 360;
export const HOLD_INTERVAL_MS = 150;

export type HoldRepeat = {
  readonly start: () => void;
  readonly stop: () => void;
};

export function createHoldRepeat(args: {
  readonly timers: Timers;
  readonly fire: () => void;
  readonly delayMs?: number;
  readonly intervalMs?: number;
}): HoldRepeat {
  let waiting: unknown = null;
  let repeating: unknown = null;
  const stop = (): void => {
    if (waiting !== null) args.timers.clearTimeout(waiting);
    if (repeating !== null) args.timers.clearInterval(repeating);
    waiting = null;
    repeating = null;
  };
  const start = (): void => {
    stop();
    waiting = args.timers.setTimeout(() => {
      waiting = null;
      args.fire();
      repeating = args.timers.setInterval(
        args.fire,
        args.intervalMs ?? HOLD_INTERVAL_MS
      );
    }, args.delayMs ?? HOLD_DELAY_MS);
  };
  return { start, stop };
}

const HEADINGS: readonly DirectionPadHeading[] = [
  'up',
  'left',
  'right',
  'down',
];

const ARROW_HEADINGS: readonly DirectionPadHeading[] = [
  'up',
  'left',
  'down',
  'right',
];

const ROTATION: Readonly<Record<DirectionPadHeading, number>> = {
  up: 0,
  right: 90,
  down: 180,
  left: 270,
};

const ARROW_SHORTCUT: Readonly<Record<DirectionPadHeading, string>> = {
  up: 'ArrowUp',
  right: 'ArrowRight',
  down: 'ArrowDown',
  left: 'ArrowLeft',
};

const DIRECTION_KEYS: Readonly<Record<string, DirectionPadHeading>> = {
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

const ARROW_WIDGET_SELECTOR =
  '[role="menu"], [role="listbox"], [role="radiogroup"], [role="tablist"], [role="slider"], [role="grid"]';

function directionHeadingFor(event: KeyboardEvent): DirectionPadHeading | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return null;
  }
  return DIRECTION_KEYS[event.key.toLowerCase()] ?? null;
}

export function useDirectionPadKeyboard(options: {
  readonly enabled: Accessor<boolean>;
  readonly boardTestId?: string | undefined;
  readonly onDirection: (
    heading: DirectionPadHeading,
    repeated: boolean
  ) => void;
}): Accessor<ReadonlySet<DirectionPadHeading>> {
  const boardSelector =
    options.boardTestId === undefined
      ? null
      : `[data-testid="${options.boardTestId}"]`;
  return useKeyMapShortcuts<DirectionPadHeading>({
    enabled: options.enabled,
    resolve: directionHeadingFor,
    isTargetBlocked: (target) => {
      if (!(target instanceof Element)) return false;
      if (boardSelector !== null && target.closest(boardSelector) !== null) {
        return false;
      }
      return target.closest(ARROW_WIDGET_SELECTOR) !== null;
    },
    trackDefaultPrevented: (target) =>
      boardSelector !== null &&
      target instanceof Element &&
      target.matches(boardSelector),
    onTrigger: options.onDirection,
  });
}

function PadButtonKeyCap(props: { readonly label: string }): JSX.Element {
  const visible = useShortcutHintsVisible();
  return (
    <Show when={visible()}>
      <kbd
        class={styles['keyCap']}
        aria-hidden="true"
        data-key-hint={props.label}
      />
    </Show>
  );
}

function useHold(pad: DirectionPadProps, fire: () => void) {
  if (pad.repeat !== true) return undefined;
  const hold = createHoldRepeat({ timers: useTimers(), fire });
  onCleanup(hold.stop);
  return hold;
}

function padAriaShortcuts(
  heading: DirectionPadHeading,
  keyHint: string | undefined
): string | undefined {
  return keyHint === undefined
    ? undefined
    : `${ARROW_SHORTCUT[heading]} ${keyHint}`;
}

function PadGlyph(props: {
  readonly heading: DirectionPadHeading;
}): JSX.Element {
  return (
    <svg class={styles['glyph']} viewBox="-12 -12 24 24" aria-hidden="true">
      <path
        d="M-7 3L0 -4L7 3"
        transform={`rotate(${ROTATION[props.heading]})`}
      />
    </svg>
  );
}

function usePadRelease(hold: HoldRepeat | undefined, reset: () => void) {
  let contact: AbortController | undefined;
  const release = () => {
    contact?.abort();
    contact = undefined;
    hold?.stop();
    reset();
  };
  onCleanup(() => contact?.abort());
  function watch(event: PointerEvent) {
    if (hold && event.currentTarget instanceof Element) {
      contact?.abort();
      contact = new AbortController();
      const doc = event.currentTarget.ownerDocument;
      const options = { signal: contact.signal };
      doc.defaultView?.addEventListener('blur', release, options);
      doc.addEventListener('visibilitychange', release, options);
    }
  }
  return { watch, release };
}

function PadButton(props: {
  heading: DirectionPadHeading;
  pad: DirectionPadProps;
}): JSX.Element {
  let pressed = false;
  const [held, setHeld] = createSignal(false);
  const inert = () => props.pad.disabled || props.pad.concealed === true;
  const active = () =>
    held() || props.pad.activeHeadings?.has(props.heading) === true;
  const keyHint = () => props.pad.keyHints?.[props.heading];
  const fire = (repeated: boolean) => {
    if (!inert()) props.pad.onDirection(props.heading, repeated);
  };
  // oxlint-disable-next-line solid/reactivity
  const hold = useHold(props.pad, () => fire(true));
  const { watch, release } = usePadRelease(hold, () => setHeld(false));
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    watch(event);
    pressed = true;
    setHeld(true);
    fire(false);
    hold?.start();
  };
  return (
    <SdkButton
      type="button"
      class={styles['button']}
      data-heading={props.heading}
      data-pressed={String(active())}
      data-testid={`${props.pad.testId}-${props.heading}`}
      aria-label={props.pad.labels[props.heading]}
      aria-keyshortcuts={padAriaShortcuts(props.heading, keyHint())}
      disabled={inert()}
      onPointerDown={onPointerDown}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={() => {
        pressed = false;
        release();
      }}
      onClick={(event) => {
        const fromPointer = pressed && event.detail !== 0;
        pressed = false;
        if (!fromPointer) fire(false);
      }}
    >
      <PadGlyph heading={props.heading} />
      <Show when={keyHint()}>
        {(label) => <PadButtonKeyCap label={label()} />}
      </Show>
    </SdkButton>
  );
}

const ARROW_KEYS = ['↑', '←', '↓', '→'] as const;
const LETTER_KEYS = ['W', 'A', 'S', 'D'] as const;

function PadKeyHints(props: { readonly label: string }): JSX.Element {
  const keyboard = useHoverCapable();
  return (
    <Show when={keyboard()}>
      <KeyHints
        testId="direction-pad-keys"
        hints={[
          { keys: ARROW_KEYS, label: '' },
          { keys: LETTER_KEYS, label: props.label },
        ]}
      />
    </Show>
  );
}

/**
 * Four large steering buttons for touch screens (`concealed`: their room
 * alone). A press steers on pointer-down, without waiting for the click,
 * and with `repeat` keeps steering while held; keyboard and assistive
 * technology activation steer on click. `keyHintLabel` adds the keyboard's
 * keys under the pad where a keyboard is likely.
 */
export function DirectionPad(props: DirectionPadProps): JSX.Element {
  return (
    <div class={styles['root']} data-size={props.size ?? 'lg'}>
      <div
        class={styles['pad']}
        data-size={props.size ?? 'lg'}
        data-layout={props.layout ?? 'cross'}
        role="group"
        data-disabled={String(props.disabled)}
        data-concealed={String(props.concealed === true)}
        {...dataAttrs({ component: 'DirectionPad', testid: props.testId })}
        aria-hidden={props.concealed === true ? 'true' : undefined}
      >
        <For each={props.layout === 'arrows' ? ARROW_HEADINGS : HEADINGS}>
          {(heading) => <PadButton heading={heading} pad={props} />}
        </For>
      </div>
      <Show when={props.keyHintLabel}>
        {(label) => <PadKeyHints label={label()} />}
      </Show>
    </div>
  );
}

export type PadPlayfieldProps = {
  /** The board; it fills the room this gives it, its tiles square and centred. */
  readonly board: JSX.Element;
  /** The controls: a pad and whatever sits with it. */
  readonly controls: JSX.Element;
  readonly testId?: string | undefined;
};

/**
 * `PadPlayfield` -- a board with its pad. Where the room is narrow the pad
 * sits under the board in the thumb zone; where it is wide the board takes
 * the room and the pad waits beside it. The room is its own container, so
 * the layout follows the space it is given, not the window.
 */
export function PadPlayfield(props: PadPlayfieldProps): JSX.Element {
  return (
    <div
      class={styles['host']}
      data-testid={props.testId}
      {...dataAttrs({ component: 'PadPlayfield' })}
    >
      <div class={styles['playfield']}>
        <div class={styles['board']} data-playfield-slot="board">
          {props.board}
        </div>
        <div class={styles['controls']} data-playfield-slot="controls">
          {props.controls}
        </div>
      </div>
    </div>
  );
}
