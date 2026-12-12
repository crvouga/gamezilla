// @io-wall-ok clock timers
import { refuseTraceSnapshots } from './timing-trace';

export type TimingPage = {
  evaluate(callback: () => unknown): Promise<unknown>;
};

export type Samples = {
  inputToFrameMs: number[];
  longTaskMs: number[];
  timeOrigin: number;
  inputs: { startTime: number; type: string; key: string | null }[];
  frames: { inputAt: number; countObservedAt: number; frameAt: number }[];
  longTasks: unknown[];
};

type TimingScope = Window & {
  sokobanSamples?: Samples | undefined;
  stopSokobanTiming?: (() => void) | undefined;
};

export function startSokobanTiming() {
  const counts = document.querySelector('[data-testid="sokoban-counts"]');
  if (!counts) throw new Error('Missing move count');
  const scope: TimingScope = window;
  const previousKeydown = window.onkeydown;
  window.onkeydown = null;
  const samples: Samples = {
    inputToFrameMs: [],
    longTaskMs: [],
    timeOrigin: performance.timeOrigin,
    inputs: [],
    frames: [],
    longTasks: [],
  };
  scope.sokobanSamples = samples;
  let inputAt: number | undefined;
  const pendingFrames = new Set<number>();
  const mark = (event: Event) => {
    inputAt = performance.now();
    const key = event instanceof KeyboardEvent ? event.key : null;
    samples.inputs.push({ startTime: inputAt, type: event.type, key });
  };
  const mutations = new MutationObserver(() => {
    if (inputAt === undefined) return;
    const start = inputAt;
    const countObservedAt = performance.now();
    inputAt = undefined;
    const frame = requestAnimationFrame(() => {
      pendingFrames.delete(frame);
      const frameAt = performance.now();
      samples.inputToFrameMs.push(frameAt - start);
      samples.frames.push({ inputAt: start, countObservedAt, frameAt });
    });
    pendingFrames.add(frame);
  });
  const tasks = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      samples.longTaskMs.push(entry.duration);
      samples.longTasks.push(entry.toJSON());
    }
  });
  for (const type of ['keydown', 'pointerdown'])
    document.addEventListener(type, mark, { capture: true });
  mutations.observe(counts, {
    attributes: true,
    attributeFilter: ['data-moves'],
  });
  tasks.observe({ type: 'longtask', buffered: false });
  scope.stopSokobanTiming = () => {
    for (const type of ['keydown', 'pointerdown'])
      document.removeEventListener(type, mark, { capture: true });
    mutations.disconnect();
    tasks.disconnect();
    for (const frame of pendingFrames) cancelAnimationFrame(frame);
    pendingFrames.clear();
    window.onkeydown = previousKeydown;
    delete scope.stopSokobanTiming;
    delete scope.sokobanSamples;
  };
}

export function stopSokobanTiming() {
  const scope: TimingScope = window;
  scope.stopSokobanTiming?.();
}

export async function withSokobanTiming<T>(
  page: TimingPage,
  measure: () => Promise<T>
): Promise<T> {
  await page.evaluate(refuseTraceSnapshots);
  try {
    await page.evaluate(startSokobanTiming);
    return await measure();
  } finally {
    await page.evaluate(stopSokobanTiming);
  }
}
