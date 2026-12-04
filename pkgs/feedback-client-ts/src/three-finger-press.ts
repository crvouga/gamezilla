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
  fingers(now: readonly Finger[]): void;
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

export function createThreeFingerPress(options: {
  readonly timers: Timers;
  readonly onPress: () => void;
}): ThreeFingerPress {
  const { timers } = options;
  let landed: readonly Finger[] | null = null;
  let timer: unknown = null;
  let over = false;
  let recognised = false;

  function stop(): void {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    landed = null;
  }
  function start(now: readonly Finger[]): void {
    stop();
    landed = now;
    timer = timers.setTimeout(() => {
      timer = null;
      landed = null;
      over = true;
      recognised = true;
      options.onPress();
    }, THREE_FINGER_PRESS_MS);
  }
  return {
    fingers(now) {
      if (now.length === 0) {
        stop();
        over = false;
        recognised = false;
        return;
      }
      if (over) return;
      if (now.length > FINGERS || (landed !== null && moved(landed, now))) {
        stop();
        over = true;
      } else if (now.length < FINGERS) stop();
      else if (landed === null || !same(landed, now)) start(now);
    },
    cancel() {
      stop();
      over = true;
    },
    holding: () => landed !== null || recognised,
    dispose: stop,
  };
}

function fingersOn(target: Node, event: Event): Finger[] {
  if (!(event instanceof TouchEvent)) return [];
  return Array.from(event.touches)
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
    press.fingers(fingersOn(target, event));
  };
  const onMenu = (event: Event): void => {
    if (press.holding()) event.preventDefault();
  };
  const touches = ['touchstart', 'touchmove', 'touchend', 'touchcancel'];
  for (const type of touches)
    target.addEventListener(type, tell, { passive: true });
  target.addEventListener('contextmenu', onMenu);
  return () => {
    for (const type of touches) target.removeEventListener(type, tell);
    target.removeEventListener('contextmenu', onMenu);
    press.dispose();
  };
}
