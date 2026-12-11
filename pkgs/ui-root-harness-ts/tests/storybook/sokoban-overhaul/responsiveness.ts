import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import {
  prepareSokobanMoves,
  runSokobanMoves,
  type TimedStep,
  walking,
} from '../../../storybook/sokoban-timed-input';
import {
  type Samples,
  withSokobanTiming,
} from '../../../storybook/sokoban-timing-probe';

declare global {
  var sokobanSamples: Samples | undefined;
}

export type TimingPlan =
  | number
  | { readonly step: TimedStep; readonly name: string };

function sokobanReport(
  name: string,
  rate: number,
  viewport: ReturnType<Page['viewportSize']>,
  samples: Samples
) {
  const sorted = [...samples.inputToFrameMs].sort((a, b) => a - b);
  return {
    name,
    cpuSlowdown: rate,
    viewport,
    samples,
    medianMs: sorted[9],
    p95Ms: sorted[18],
    maxMs: sorted[19],
    harness:
      'Storybook highlight addon disabled before navigation; preview keydown forwarding to the manager removed while timing.',
    limits:
      'Chromium emulation on a hosted runner; key or pointer press to next animation frame after move-count DOM update. Not physical display latency, network saving latency or a physical low-end device benchmark. Reduced motion follows the canonical harness.',
  };
}

type SokobanReport = ReturnType<typeof sokobanReport>;

async function publishSokobanReport(
  info: TestInfo,
  report: SokobanReport,
  samples: Samples,
  rate: number
): Promise<void> {
  await info.attach(`${report.name}.json`, {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  process.stdout.write(
    `SOKOBAN_TIMING ${JSON.stringify({
      test: info.title,
      name: report.name,
      viewport: report.viewport,
      cpuSlowdown: rate,
      medianMs: report.medianMs,
      p95Ms: report.p95Ms,
      maxMs: report.maxMs,
      longTasks: samples.longTaskMs.length,
      inputToFrameMs: samples.inputToFrameMs,
      timeOrigin: samples.timeOrigin,
      inputs: samples.inputs,
      frames: samples.frames,
      longTaskEntries: samples.longTasks,
      workerIndex: info.workerIndex,
      parallelIndex: info.parallelIndex,
    })}\n`
  );
}

export async function measureSokoban(
  page: Page,
  info: TestInfo,
  rate: number,
  plan: TimingPlan = 2
) {
  const step = typeof plan === 'number' ? walking(plan) : plan.step;
  const name = typeof plan === 'number' ? 'responsiveness' : plan.name;
  const moves = await prepareSokobanMoves(page);
  await page.getByTestId('sokoban-board').focus();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  try {
    const samples = await withSokobanTiming(page, async () => {
      await runSokobanMoves(page, step, moves.readAfterFrame);
      const recorded = await page.evaluate(() => window.sokobanSamples);
      if (!recorded) throw new Error('sokobanSamples was not recorded');
      return recorded;
    });
    expect(samples.inputToFrameMs).toHaveLength(20);
    const report = sokobanReport(name, rate, page.viewportSize(), samples);
    await publishSokobanReport(info, report, samples, rate);
    const frames = rate === 1 ? 2 : 3;
    expect(report.p95Ms ?? Infinity).toBeLessThanOrEqual(frames * 16.7);
    expect(samples.longTaskMs).toEqual([]);
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.detach();
    await moves.dispose();
  }
}
