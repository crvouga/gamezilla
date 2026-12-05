import type { Timers } from '@pkgs/clock-shared-ts/types';

export const THREE_FINGER_PRESS_MS = 1000;
export const THREE_FINGER_WOBBLE_PX = 10;
const FINGERS = 3;

export type Finger = {
  readonly id: number;
  readonly x: number;
  readonly y: number;
};

export type ThreeFingerPress = {
  fingers(now: readonly Finger[], released?: readonly Finger[]): void;
  cancel(): void;
  holding(): boolean;
  dispose(): void;
};

function moved(from: readonly Finger[], now: readonly Finger[]): boolean {
  return now.some((finger) => {
    const origin = from.find((other) => other.id === finger.id);
    return (
      origin !== undefined &&
      Math.hypot(finger.x - origin.x, finger.y - origin.y) >
        THREE_FINGER_WOBBLE_PX
    );
  });
}

function same(from: readonly Finger[], now: readonly Finger[]): boolean {
  return now.every((finger) => from.some((other) => other.id === finger.id));
}

type PressOptions = {
  readonly timers: Timers;
  readonly onPress: () => void;
};

class Press implements ThreeFingerPress {
  private landed: readonly Finger[] | null = null;
  private timer: unknown = null;
  private over = false;
  private recognised = false;
  private remaining = FINGERS;

  constructor(private readonly options: PressOptions) {}

  private stop(): void {
    if (this.timer !== null) this.options.timers.clearTimeout(this.timer);
    this.timer = null;
  }

  private start(now: readonly Finger[]): void {
    this.landed = now;
    this.remaining = FINGERS;
    this.timer = this.options.timers.setTimeout(() => {
      this.timer = null;
      this.landed = null;
      this.over = true;
      this.recognised = true;
      this.options.onPress();
    }, THREE_FINGER_PRESS_MS);
  }

  private invalid(
    now: readonly Finger[],
    released: readonly Finger[]
  ): boolean {
    return (
      this.landed !== null &&
      (moved(this.landed, [...now, ...released]) ||
        !same(this.landed, now) ||
        now.length > this.remaining)
    );
  }

  fingers(now: readonly Finger[], released: readonly Finger[] = []): void {
    if (this.invalid(now, released)) this.cancel();
    if (now.length === 0) {
      const tapped = this.landed !== null && !this.over;
      this.dispose();
      this.over = false;
      this.recognised = false;
      if (tapped) this.options.onPress();
      return;
    }
    if (this.over) return;
    if (now.length > FINGERS) this.cancel();
    else if (this.landed !== null) {
      this.remaining = now.length;
      // Wait for every finger to lift before opening over the app.
      if (this.remaining < FINGERS) this.stop();
    } else if (now.length === FINGERS) this.start(now);
  }

  cancel(): void {
    this.dispose();
    this.over = true;
  }

  holding(): boolean {
    return this.landed !== null || this.recognised;
  }

  dispose(): void {
    this.stop();
    this.landed = null;
  }
}

export function createThreeFingerPress(
  options: PressOptions
): ThreeFingerPress {
  return new Press(options);
}

function fingersOn(target: Node, event: Event, released = false): Finger[] {
  if (!(event instanceof TouchEvent)) return [];
  return Array.from(released ? event.changedTouches : event.touches)
    .filter(
      (touch) => touch.target instanceof Node && target.contains(touch.target)
    )
    .map((touch) => ({
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
    }));
}

export function installThreeFingerPress(options: {
  readonly target: Node;
  readonly timers: Timers;
  readonly onPress: () => void;
}): () => void {
  const { target } = options;
  const press = createThreeFingerPress(options);
  const tell = (event: Event): void => {
    if (event.type === 'touchcancel') press.cancel();
    press.fingers(
      fingersOn(target, event),
      event.type === 'touchend' ? fingersOn(target, event, true) : []
    );
  };
  const onMenu = (event: Event): void => {
    if (press.holding()) event.preventDefault();
  };
  const touches = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];
  for (const type of touches)
    target.addEventListener(type, tell, { passive: true, capture: true });
  target.addEventListener('contextmenu', onMenu);
  return () => {
    for (const type of touches)
      target.removeEventListener(type, tell, { capture: true });
    target.removeEventListener('contextmenu', onMenu);
    press.dispose();
  };
}
