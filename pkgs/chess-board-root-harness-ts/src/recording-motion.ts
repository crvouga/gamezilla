import { xyToSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { BoardOrientation } from '@pkgs/chess-board-core-shared-ts/types';
import type {
  AnimateTransform,
  BoardMotionEnvironment,
} from '@pkgs/chess-board-root-shared-ts/board-motion';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { type Accessor, createSignal, untrack } from 'solid-js';

const CELL = /^translate\((-?[\d.]+)cqw, (-?[\d.]+)cqw\)$/;

type Running = {
  readonly from: string;
  readonly to: string;
  readonly start: number;
  readonly durationMs: number;
};

function cellOf(transform: string): { x: number; y: number } | null {
  const m = CELL.exec(transform);
  if (m === null) return null;
  return { x: Number(m[1]) / 12.5, y: Number(m[2]) / 12.5 };
}

export function squareOfTransform(
  transform: string,
  orientation: BoardOrientation
): string {
  const cell = cellOf(transform);
  if (cell === null) return transform.includes('px') ? 'hand' : transform;
  if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y)) return 'mid';
  return xyToSquare(cell.x + 0.5, cell.y + 0.5, 8, orientation) ?? 'off';
}

function paintedAt(run: Running, now: number): string {
  const from = cellOf(run.from);
  const to = cellOf(run.to);
  if (from === null || to === null) return run.to;
  const t = Math.min(1, Math.max(0, (now - run.start) / run.durationMs));
  const x = (from.x + (to.x - from.x) * t) * 12.5;
  const y = (from.y + (to.y - from.y) * t) * 12.5;
  return `translate(${x}cqw, ${y}cqw)`;
}

export type EarlierCompletionSlot = {
  callback: (() => void) | undefined;
};

export type RecordingMotion = {
  readonly env: BoardMotionEnvironment;
  readonly slides: Accessor<readonly string[]>;
  readonly active: () => number;
  readonly activePieces: () => readonly { piece: string; square: string }[];
  readonly setReducedMotion: (on: boolean) => void;
  readonly setHidden: (hidden: boolean) => void;
  readonly finishEarlier: () => boolean;
  readonly hasEarlierCompletion: () => boolean;
  readonly earlierCompletion: EarlierCompletionSlot;
};

type RecordingMotionArgs = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly orientation: Accessor<BoardOrientation>;
  readonly reducedMotion: boolean;
  readonly lowEnd: boolean;
  readonly webAnimations: boolean;
  readonly earlierCompletion?: EarlierCompletionSlot;
};

type AnimationBook = {
  readonly running: Map<HTMLElement, Running>;
  readonly earlierCompletion: EarlierCompletionSlot;
  readonly recordSlide: (line: string) => void;
};

function slideLine(
  element: HTMLElement,
  move: {
    readonly from: string;
    readonly to: string;
    readonly durationMs: number;
  },
  orientation: BoardOrientation
): string {
  const piece = element.dataset['piece'] ?? '?';
  const source = squareOfTransform(move.from, orientation);
  const target = squareOfTransform(move.to, orientation);
  return `${piece}:${source}>${target}@${move.durationMs}`;
}

function forgetRun(
  running: Map<HTMLElement, Running>,
  element: HTMLElement,
  run: Running
): void {
  if (running.get(element) === run) running.delete(element);
}

function createAnimate(
  args: Pick<RecordingMotionArgs, 'clock' | 'timers' | 'orientation'>,
  book: AnimationBook
): AnimateTransform {
  return (element, from, to, durationMs) => {
    const orientation = untrack(args.orientation);
    book.recordSlide(slideLine(element, { from, to, durationMs }, orientation));
    const run = { from, to, start: args.clock.now(), durationMs };
    book.running.set(element, run);
    let onFinish: (() => void) | undefined;
    const handle = args.timers.setTimeout(() => {
      forgetRun(book.running, element, run);
      onFinish?.();
    }, durationMs);
    return {
      cancel: () => {
        args.timers.clearTimeout(handle);
        forgetRun(book.running, element, run);
        if (onFinish !== undefined) book.earlierCompletion.callback = onFinish;
      },
      onFinish: (callback) => {
        onFinish = callback;
      },
    };
  };
}

function paintedTransform(
  running: Map<HTMLElement, Running>,
  clock: Clock,
  element: HTMLElement
): string {
  const run = running.get(element);
  return run === undefined
    ? element.style.transform
    : paintedAt(run, clock.now());
}

function activePieces(running: Map<HTMLElement, Running>) {
  return [...running.keys()].map((element) => ({
    piece: element.dataset['piece'] ?? '',
    square: element.dataset['pieceSquare'] ?? '',
  }));
}

function finishEarlierCompletion(slot: EarlierCompletionSlot): boolean {
  const callback = slot.callback;
  slot.callback = undefined;
  callback?.();
  return callback !== undefined;
}

export function createRecordingMotion(
  args: RecordingMotionArgs
): RecordingMotion {
  const [slides, setSlides] = createSignal<readonly string[]>([]);
  const [reduced, setReduced] = createSignal(args.reducedMotion);
  const [hidden, setHidden] = createSignal(false);
  const running = new Map<HTMLElement, Running>();
  const earlierCompletion = args.earlierCompletion ?? { callback: undefined };
  const animate = createAnimate(args, {
    running,
    earlierCompletion,
    recordSlide: (line) => setSlides((prev) => [...prev, line]),
  });
  return {
    env: {
      animate: args.webAnimations ? animate : null,
      prefersReducedMotion: reduced,
      lowEnd: args.lowEnd,
      hidden,
      paintedTransform: (element) =>
        paintedTransform(running, args.clock, element),
    },
    slides,
    active: () => running.size,
    activePieces: () => activePieces(running),
    setReducedMotion: setReduced,
    setHidden,
    finishEarlier: () => finishEarlierCompletion(earlierCompletion),
    hasEarlierCompletion: () => earlierCompletion.callback !== undefined,
    earlierCompletion,
  };
}
