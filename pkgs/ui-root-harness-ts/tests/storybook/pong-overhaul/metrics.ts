// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import { timingMicroseconds } from '../../../storybook/timing-measurement';
import { refuseTraceSnapshots } from '../../../storybook/timing-trace';
import { logSummary } from './log-evidence';

type Samples = {
  frames: number[];
  inputs: number[];
  longTasks: number[];
  longFrames: {
    duration: number;
    blocking: number;
    scripts: { invoker: string; source: string; duration: number }[];
  }[];
  handlers: number[];
  inputToPaddle: number[];
  addedNodes: number;
  removedNodes: number;
};

type LoafScript = {
  invoker: string;
  sourceURL: string;
  sourceFunctionName: string;
  duration: number;
};

type LongAnimationFrame = PerformanceEntry & {
  blockingDuration: number;
  scripts: LoafScript[];
};

type PongSession = {
  samples: Samples;
  teardowns: (() => void)[];
  pendingInputStart: number | undefined;
};

declare global {
  var pongMetricsSession: PongSession | undefined;
}

export async function startPongMetrics(page: Page) {
  await page.evaluate(refuseTraceSnapshots);
  await page.evaluate(openPongSession);
  await page.evaluate(sampleFrames);
  await page.evaluate(observePaddleInput);
  await page.evaluate(observePaddleMutations);
  await page.evaluate(observeLongTasks);
}

export async function finishPongMetrics(
  page: Page,
  info: TestInfo,
  cpuRate: number
) {
  const samples = await page.evaluate(stopPongSession);
  expect(samples.inputs.length).toBeGreaterThanOrEqual(24);
  const summary = summarizePong(page, info, samples, cpuRate);
  logSummary('PONG_TIMING', summary);
  await info.attach('pong-responsiveness', {
    contentType: 'application/json',
    body: JSON.stringify(
      {
        cpuRate,
        viewport: page.viewportSize(),
        browser: page.context().browser()?.version(),
        samples,
        limits: PONG_LIMITS,
      },
      null,
      2
    ),
  });
  expectPongBudgets(samples, summary, cpuRate);
}

const PONG_LIMITS =
  'Chromium component fixture. handlers brackets page input handling from a window capture listener to a document bubble listener after the delegated Solid handler, excluding the Storybook window key forwarding; the Storybook highlight addon is disabled because production pages never run it. inputToPaddle is input that can move a paddle (a paddle key, a press, or a drag with a button held) to the first controlled-paddle position mutation, before paint. Two-animation-frame proxy excludes hardware touch latency, display scanout, continuous production simulation and network latency. CPU throttling is not a physical low-end device.';

function percentile(values: number[], p: number): number | undefined {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
}

function summarizePong(
  page: Page,
  info: TestInfo,
  samples: Samples,
  cpuRate: number
) {
  return {
    test: info.title,
    viewport: page.viewportSize(),
    cpuRate,
    inputs: samples.inputs.length,
    firstInputToPaddle: samples.inputToPaddle[0],
    inputToPaddleP50: percentile(samples.inputToPaddle, 0.5),
    inputToPaddleP95: percentile(samples.inputToPaddle, 0.95),
    handlerP50: percentile(samples.handlers, 0.5),
    handlerP95: percentile(samples.handlers, 0.95),
    twoFrameP95: percentile(samples.inputs, 0.95),
    frameP50: percentile(samples.frames, 0.5),
    frameP95: percentile(samples.frames, 0.95),
    longTasks: samples.longTasks,
    longFrames: samples.longFrames,
    drawingNodesAdded: samples.addedNodes,
    drawingNodesRemoved: samples.removedNodes,
  };
}

function expectPongBudgets(
  samples: Samples,
  summary: ReturnType<typeof summarizePong>,
  cpuRate: number
) {
  const frames = cpuRate === 1 ? 2 : 3;
  expect(samples.inputToPaddle.length).toBeGreaterThanOrEqual(24);
  const budget = timingMicroseconds(frames * 16.7);
  expect(
    timingMicroseconds(summary.inputToPaddleP95 ?? Infinity)
  ).toBeLessThanOrEqual(budget);
  expect(timingMicroseconds(summary.frameP95 ?? Infinity)).toBeLessThanOrEqual(
    budget
  );
  expect(samples.longTasks.filter((duration) => duration >= 100)).toEqual([]);
  expect([samples.addedNodes, samples.removedNodes]).toEqual([0, 0]);
}

function openPongSession(): void {
  pongMetricsSession = {
    samples: {
      frames: [],
      inputs: [],
      longTasks: [],
      longFrames: [],
      handlers: [],
      inputToPaddle: [],
      addedNodes: 0,
      removedNodes: 0,
    },
    teardowns: [],
    pendingInputStart: undefined,
  };
}

function sampleFrames(): void {
  const session = pongMetricsSession;
  if (!session) throw new Error('Pong metrics were not started');
  const { samples } = session;
  const sampling = { running: true };
  session.teardowns.push(() => {
    sampling.running = false;
  });
  const nextFrame = () =>
    new Promise<number>((resolve) => requestAnimationFrame(resolve));
  void (async () => {
    let previous = performance.now();
    for (let sampled = 0; sampled < 100000; sampled++) {
      const time = await nextFrame();
      if (!sampling.running) return;
      samples.frames.push(time - previous);
      previous = time;
    }
  })();
}

function observePaddleInput(): void {
  const session = pongMetricsSession;
  if (!session) throw new Error('Pong metrics were not started');
  const court = document.querySelector('[data-component="PaddleCourt"]');
  if (!court) throw new Error('Missing Pong court');
  const paddleKeys = new Set(['arrowup', 'arrowdown', 'w', 's']);
  let handlerStart = 0;
  const handlerBegin = () => {
    handlerStart = performance.now();
  };
  const handlerEnd = () => {
    session.samples.handlers.push(performance.now() - handlerStart);
  };
  const input = (event: Event) => {
    if (
      (event instanceof KeyboardEvent &&
        !paddleKeys.has(event.key.toLowerCase())) ||
      (event instanceof PointerEvent &&
        event.type === 'pointermove' &&
        event.buttons === 0)
    )
      return;
    const start = performance.now();
    session.pendingInputStart ??= start;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        session.samples.inputs.push(performance.now() - start);
      })
    );
  };
  const types = ['keydown', 'pointermove'];
  for (const type of types) {
    window.addEventListener(type, handlerBegin, { capture: true });
    document.addEventListener(type, handlerEnd);
  }
  court.addEventListener('keydown', input);
  court.addEventListener('pointerdown', input);
  court.addEventListener('pointermove', input);
  session.teardowns.push(() => {
    court.removeEventListener('keydown', input);
    court.removeEventListener('pointerdown', input);
    court.removeEventListener('pointermove', input);
    for (const type of types) {
      window.removeEventListener(type, handlerBegin, { capture: true });
      document.removeEventListener(type, handlerEnd);
    }
  });
}

function observePaddleMutations(): void {
  const session = pongMetricsSession;
  if (!session) throw new Error('Pong metrics were not started');
  const court = document.querySelector('[data-component="PaddleCourt"]');
  if (!court) throw new Error('Missing Pong court');
  const mutations = new MutationObserver((records) => {
    for (const record of records) {
      const pending = session.pendingInputStart;
      if (
        record.type === 'attributes' &&
        pending !== undefined &&
        record.target instanceof Element &&
        record.target.getAttribute('data-controlled') === 'true'
      ) {
        session.samples.inputToPaddle.push(performance.now() - pending);
        session.pendingInputStart = undefined;
      }
      if (record.target instanceof Element && record.target.closest('svg')) {
        session.samples.addedNodes += record.addedNodes.length;
        session.samples.removedNodes += record.removedNodes.length;
      }
    }
  });
  mutations.observe(court, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['y'],
  });
  session.teardowns.push(() => {
    mutations.disconnect();
  });
}

function observeLongTasks(): void {
  const session = pongMetricsSession;
  if (!session) throw new Error('Pong metrics were not started');
  const isLongAnimationFrame = (
    entry: PerformanceEntry
  ): entry is LongAnimationFrame =>
    'blockingDuration' in entry &&
    'scripts' in entry &&
    Array.isArray(entry.scripts);
  const longTasks = new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      session.samples.longTasks.push(entry.duration);
  });
  longTasks.observe({ entryTypes: ['longtask'] });
  const frameObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries().filter(isLongAnimationFrame))
      session.samples.longFrames.push({
        duration: Math.round(entry.duration),
        blocking: Math.round(entry.blockingDuration),
        scripts: [...entry.scripts]
          .sort((a, b) => b.duration - a.duration)
          .slice(0, 3)
          .map((script) => ({
            invoker: script.invoker.slice(0, 60),
            source:
              `${script.sourceURL.split('/').pop() ?? ''}:${script.sourceFunctionName}`.slice(
                0,
                80
              ),
            duration: Math.round(script.duration),
          })),
      });
  });
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))
    frameObserver.observe({ type: 'long-animation-frame' });
  session.teardowns.push(() => {
    longTasks.disconnect();
    frameObserver.disconnect();
  });
}

async function stopPongSession(): Promise<Samples> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
  const session = pongMetricsSession;
  if (!session) throw new Error('Pong metrics were not started');
  for (const teardown of session.teardowns) teardown();
  return session.samples;
}
