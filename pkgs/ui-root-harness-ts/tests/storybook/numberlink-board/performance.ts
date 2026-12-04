// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import { attachJson } from './evidence';

type Measurements = {
  inputToFrameMs: number[];
  longTasksMs: number[];
  frameGapsMs: number[];
  active: boolean;
};

declare global {
  var numberlinkMeasurements: Measurements | undefined;
}

export async function startMeasurements(page: Page, cpuRate: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  await page.evaluate(() => {
    const values: Measurements = {
      inputToFrameMs: [],
      longTasksMs: [],
      frameGapsMs: [],
      active: true,
    };
    Object.assign(window, { numberlinkMeasurements: values });
    const nextFrame = () =>
      new Promise<number>((resolve) => requestAnimationFrame(resolve));
    const sampleFrames = async () => {
      let previous: number | undefined;
      for (let frameIndex = 0; frameIndex < 1_000_000; frameIndex++) {
        const time = await nextFrame();
        if (!values.active) break;
        if (previous !== undefined) values.frameGapsMs.push(time - previous);
        previous = time;
      }
    };
    void sampleFrames();
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        values.longTasksMs.push(entry.duration);
    });
    observer.observe({ type: 'longtask' });
    const board = document.querySelector('[data-testid="numberlink-board"]');
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown'])
      board?.addEventListener(type, (event) => {
        const start = event.timeStamp;
        requestAnimationFrame(() => {
          values.inputToFrameMs.push(performance.now() - start);
        });
      });
  });
  return session;
}

export async function reportMeasurements(
  page: Page,
  info: TestInfo,
  cpuRate: number
) {
  const values = await page.evaluate(() => {
    const measured = window.numberlinkMeasurements;
    if (!measured) throw new Error('Missing numberlink measurements');
    measured.active = false;
    return {
      ...measured,
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
    };
  });
  const ordered = [...values.inputToFrameMs].sort((a, b) => a - b);
  const frames = [...values.frameGapsMs].sort((a, b) => a - b);
  await attachJson(info, 'performance', {
    ...values,
    cpuRate,
    sampleCount: ordered.length,
    p50Ms: ordered[Math.floor(ordered.length * 0.5)],
    p95Ms: ordered[Math.floor(ordered.length * 0.95)],
    maxMs: ordered.at(-1),
    frameP95Ms: frames[Math.floor(frames.length * 0.95)],
    frameMaxMs: frames.at(-1),
    limitation:
      'Event timestamp to next animation frame; excludes paint completion and physical display latency. Desktop CPU throttling approximates CPU pressure, not a real mobile device. Input pacing is automated.',
  });
}
