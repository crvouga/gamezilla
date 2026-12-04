import type { AnimateTransform, MotionHandle } from './board-motion';

export type PieceAnimatorArgs = {
  readonly animate: () => AnimateTransform | null;
  readonly paintedTransform: (element: HTMLElement) => string;
};

export type Arrival = {
  readonly rows: unknown;
  readonly replacement: boolean;
};

export type PlaceOptions = {
  readonly slide: boolean;
  readonly durationMs: number;
  readonly arrival?: Arrival;
};

export type PieceAnimator = {
  readonly place: (
    element: HTMLElement,
    target: string,
    options: PlaceOptions
  ) => void;
  readonly grab: (element: HTMLElement) => void;
  readonly release: (element: HTMLElement, options: PlaceOptions) => void;
  readonly restingOf: (element: HTMLElement) => string | undefined;
  readonly remove: (element: HTMLElement) => void;
  readonly arrive: (arrival: Arrival) => void;
  readonly interrupt: () => void;
  readonly dispose: () => void;
};

const MATRIX = /^matrix\(([^)]+)\)$/;

export function translateOfMatrix(painted: string): string {
  const match = MATRIX.exec(painted.trim());
  if (match === null) return painted === 'none' ? '' : painted;
  const parts = (match[1] ?? '').split(',').map((p) => Number(p.trim()));
  const [a, b, c, d, e, f] = parts;
  if (a !== 1 || b !== 0 || c !== 0 || d !== 1) return painted;
  return `translate(${e ?? 0}px, ${f ?? 0}px)`;
}

type Running = Map<HTMLElement, MotionHandle>;

function stopSlide(running: Running, element: HTMLElement): boolean {
  const handle = running.get(element);
  if (handle === undefined) return false;
  running.delete(element);
  handle.cancel();
  return true;
}

function startSlide(
  running: Running,
  animate: AnimateTransform | null,
  slide: {
    readonly element: HTMLElement;
    readonly from: string;
    readonly to: string;
    readonly durationMs: number;
  }
): void {
  if (animate === null) return;
  const { element } = slide;
  const handle = animate(element, slide.from, slide.to, slide.durationMs);
  running.set(element, handle);
  handle.onFinish(() => {
    if (running.get(element) === handle) running.delete(element);
  });
}

function createArrivalGate(busy: () => boolean, settle: () => void) {
  let rows: unknown;
  let slides = true;
  let replacementArriving = false;
  return {
    arrive(arrival: Arrival): void {
      if (arrival.rows === rows) return;
      rows = arrival.rows;
      slides = !arrival.replacement || !busy();
      replacementArriving = arrival.replacement && slides;
      if (!slides) settle();
    },
    interrupt(): void {
      if (replacementArriving) settle();
      replacementArriving = false;
    },
    slides: () => slides,
  };
}

type ArrivalGate = ReturnType<typeof createArrivalGate>;

type AnimatorState = {
  readonly args: PieceAnimatorArgs;
  readonly resting: WeakMap<HTMLElement, string>;
  readonly running: Running;
  readonly grabbed: WeakSet<HTMLElement>;
  readonly gate: ArrivalGate;
};

type SlideRequest = {
  readonly element: HTMLElement;
  readonly from: string;
  readonly to: string;
  readonly durationMs: number;
};

function stopMotion(state: AnimatorState, element: HTMLElement): boolean {
  return stopSlide(state.running, element);
}

function slideElement(state: AnimatorState, slide: SlideRequest): void {
  if (slide.from === '' || slide.from === slide.to || slide.durationMs <= 0)
    return;
  startSlide(state.running, state.args.animate(), slide);
}

function moveElement(
  state: AnimatorState,
  element: HTMLElement,
  target: string,
  options: PlaceOptions
): void {
  const midFlight = state.running.has(element);
  let from = element.style.transform;
  if (midFlight) {
    if (options.slide)
      from = translateOfMatrix(state.args.paintedTransform(element));
    stopMotion(state, element);
  }
  state.resting.set(element, target);
  element.style.transform = target;
  if (options.slide)
    slideElement(state, {
      element,
      from,
      to: target,
      durationMs: options.durationMs,
    });
}

function settleAll(running: Running): void {
  for (const handle of running.values()) handle.cancel();
  running.clear();
}

function placeElement(
  state: AnimatorState,
  element: HTMLElement,
  target: string,
  options: PlaceOptions
): void {
  if (options.arrival !== undefined) state.gate.arrive(options.arrival);
  if (state.grabbed.has(element)) {
    state.resting.set(element, target);
    return;
  }
  if (isAlreadyAt(state, element, target)) return;
  const slides =
    options.slide && (options.arrival === undefined || state.gate.slides());
  moveElement(state, element, target, { ...options, slide: slides });
}

function isAlreadyAt(
  state: AnimatorState,
  element: HTMLElement,
  target: string
): boolean {
  return (
    state.resting.get(element) === target &&
    (state.running.has(element) || element.style.transform === target)
  );
}

function grabElement(state: AnimatorState, element: HTMLElement): void {
  state.grabbed.add(element);
  if (!state.running.has(element)) return;
  const painted = translateOfMatrix(state.args.paintedTransform(element));
  stopMotion(state, element);
  if (painted !== '') element.style.transform = painted;
}

function releaseElement(
  state: AnimatorState,
  element: HTMLElement,
  options: PlaceOptions
): void {
  if (!state.grabbed.delete(element)) return;
  const target = state.resting.get(element);
  if (target === undefined || element.style.transform === target) return;
  moveElement(state, element, target, options);
}

function removeElement(state: AnimatorState, element: HTMLElement): void {
  stopMotion(state, element);
  state.grabbed.delete(element);
  state.resting.delete(element);
}

export function createPieceAnimator(args: PieceAnimatorArgs): PieceAnimator {
  const running: Running = new Map();
  const gate = createArrivalGate(
    () => running.size > 0,
    () => settleAll(running)
  );
  const state: AnimatorState = {
    args,
    resting: new WeakMap(),
    running,
    grabbed: new WeakSet(),
    gate,
  };

  return {
    place: (element, target, options) =>
      placeElement(state, element, target, options),
    grab: (element) => grabElement(state, element),
    release: (element, options) => releaseElement(state, element, options),
    restingOf: (element) => state.resting.get(element),
    remove: (element) => removeElement(state, element),
    arrive: gate.arrive,
    interrupt: gate.interrupt,
    dispose: () => settleAll(running),
  };
}
