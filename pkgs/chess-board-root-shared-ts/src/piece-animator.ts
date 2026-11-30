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

export function createPieceAnimator(args: PieceAnimatorArgs): PieceAnimator {
  const resting = new WeakMap<HTMLElement, string>();
  const running: Running = new Map();
  const grabbed = new WeakSet<HTMLElement>();

  const stop = (element: HTMLElement): boolean => stopSlide(running, element);
  const slide = (
    element: HTMLElement,
    from: string,
    to: string,
    durationMs: number
  ): void => {
    if (from === '' || from === to || durationMs <= 0) return;
    startSlide(running, args.animate(), { element, from, to, durationMs });
  };

  const moveTo = (
    element: HTMLElement,
    target: string,
    options: PlaceOptions
  ): void => {
    const midFlight = running.has(element);
    let from = element.style.transform;
    if (midFlight) {
      if (options.slide)
        from = translateOfMatrix(args.paintedTransform(element));
      stop(element);
    }
    resting.set(element, target);
    element.style.transform = target;
    if (options.slide) slide(element, from, target, options.durationMs);
  };

  const settle = (): void => {
    for (const handle of running.values()) handle.cancel();
    running.clear();
  };

  const gate = createArrivalGate(() => running.size > 0, settle);

  return {
    place(element, target, options) {
      if (options.arrival !== undefined) gate.arrive(options.arrival);
      if (grabbed.has(element)) {
        resting.set(element, target);
        return;
      }
      if (
        resting.get(element) === target &&
        (running.has(element) || element.style.transform === target)
      ) {
        return;
      }
      const slides =
        options.slide && (options.arrival === undefined || gate.slides());
      moveTo(element, target, { ...options, slide: slides });
    },
    grab(element) {
      grabbed.add(element);
      if (!running.has(element)) return;
      const painted = translateOfMatrix(args.paintedTransform(element));
      stop(element);
      if (painted !== '') element.style.transform = painted;
    },
    release(element, options) {
      if (!grabbed.delete(element)) return;
      const target = resting.get(element);
      if (target === undefined || element.style.transform === target) return;
      moveTo(element, target, options);
    },
    restingOf: (element) => resting.get(element),
    remove(element) {
      stop(element);
      grabbed.delete(element);
      resting.delete(element);
    },
    arrive: gate.arrive,
    interrupt: gate.interrupt,
    dispose: settle,
  };
}
