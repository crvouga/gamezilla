// @io-wall-ok filesystem process environment clock timers
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHROME_FOR_TESTING_TOOL,
  chromeForTestingBinary,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-for-testing';
import { findChrome } from '@pkgs/ui-testing-bun-webview-server-ts/test-browser';
import { chromium, type Page } from '@playwright/test';

export const LOW_END_MOBILE_NAV_BUDGETS = {
  cpuThrottleRate: 4,
  viewportWidth: 390,
  viewportHeight: 844,
  maxP95FrameMs: 34,
  maxFramesOver50Ms: 1,
  maxUpdateLatencyMs: 32,
  maxLongTaskMs: 100,
} as const;

export type NavTransitionPerfReport = {
  readonly forwardUpdateMs: number;
  readonly backwardUpdateMs: number;
  readonly rapidInterruptedCount: number;
  readonly p95FrameMs: number;
  readonly maxFrameMs: number;
  readonly framesOver50Ms: number;
  readonly maxLongTaskMs: number;
  readonly stuckNavTransitionAttr: boolean;
};

type BudgetCheck = readonly [boolean, string];

export function evaluateNavTransitionPerf(
  report: NavTransitionPerfReport
): readonly string[] {
  const b = LOW_END_MOBILE_NAV_BUDGETS;
  const checks: readonly BudgetCheck[] = [
    [
      report.stuckNavTransitionAttr,
      'data-nav-transition attribute remained stuck after settle',
    ],
    [
      report.forwardUpdateMs > b.maxUpdateLatencyMs,
      `forward update ${report.forwardUpdateMs.toFixed(1)}ms > ${String(b.maxUpdateLatencyMs)}ms`,
    ],
    [
      report.backwardUpdateMs > b.maxUpdateLatencyMs,
      `backward update ${report.backwardUpdateMs.toFixed(1)}ms > ${String(b.maxUpdateLatencyMs)}ms`,
    ],
    [
      report.p95FrameMs > b.maxP95FrameMs,
      `p95 frame gap ${report.p95FrameMs.toFixed(1)}ms > ${String(b.maxP95FrameMs)}ms`,
    ],
    [
      report.framesOver50Ms > b.maxFramesOver50Ms,
      `frames over 50ms: ${String(report.framesOver50Ms)} > ${String(b.maxFramesOver50Ms)}`,
    ],
    [
      report.maxLongTaskMs > b.maxLongTaskMs,
      `max long task ${report.maxLongTaskMs.toFixed(1)}ms > ${String(b.maxLongTaskMs)}ms`,
    ],
  ];
  return checks.filter(([failed]) => failed).map(([, msg]) => msg);
}

function chromeExecutable(): string {
  const explicit = process.env['BUN_CHROME_PATH'];
  if (explicit !== undefined && explicit !== '') return explicit;
  const found = findChrome();
  if (found !== null) return found;
  const testing = process.env['CHROME_FOR_TESTING'];
  if (testing !== undefined && testing !== '') return testing;
  const mise = spawnSync('mise', ['where', CHROME_FOR_TESTING_TOOL], {
    encoding: 'utf8',
  });
  if (mise.status === 0 && mise.stdout.trim() !== '') {
    return chromeForTestingBinary(mise.stdout.trim());
  }
  throw new Error(
    'Navigation transition perf test needs Chrome. Set BUN_CHROME_PATH or install chrome-for-testing.'
  );
}

function harnessHtml(motionCss: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>
    :root {
      --ui-duration-fast: 120ms;
      --ui-duration-normal: 250ms;
      --ui-duration-slow: 320ms;
      --ui-easing-standard: cubic-bezier(0.2, 0, 0, 1);
      --ui-easing-exit: cubic-bezier(0.4, 0, 1, 1);
      --ui-space-xs: 4px;
      --ui-opacity-muted: 0.6;
    }
    html, body { margin: 0; height: 100%; overflow: hidden; font-family: system-ui; }
    [data-component="AppFrame"] { display: flex; flex-direction: column; height: 100%; }
    [data-region="header"] { height: 56px; flex: none; background: #1e293b; color: #fff; display: flex; align-items: center; padding: 0 16px; }
    [data-region="content"] { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; background: #f8fafc; }
    .card { height: 56px; margin-bottom: 10px; border-radius: 12px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
    ${motionCss}
  </style>
</head>
<body>
  <main data-component="AppFrame" data-mode="compact">
    <div data-region="header">App Chrome</div>
    <div data-region="content" id="screen"></div>
  </main>
</body>
</html>`;
}

type FrameRecorder = {
  frames: number[];
  longTasks: number[];
  recording: boolean;
  active: ViewTransition | null;
  generation: number;
};

declare global {
  var __navPerfRecorder: FrameRecorder | undefined;
}

async function installRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state: FrameRecorder = {
      frames: [],
      longTasks: [],
      recording: true,
      active: null,
      generation: 0,
    };
    window.__navPerfRecorder = state;
    const recordFrames = async (): Promise<void> => {
      for (let i = 0; i < 600; i += 1) {
        const ts = await new Promise<number>((resolveFrame) =>
          requestAnimationFrame(resolveFrame)
        );
        if (!state.recording) return;
        state.frames.push(ts);
      }
    };
    void recordFrames();
    if (
      typeof PerformanceObserver !== 'undefined' &&
      PerformanceObserver.supportedEntryTypes.includes('longtask')
    ) {
      new PerformanceObserver((list) => {
        if (!state.recording) return;
        for (const entry of list.getEntries()) {
          state.longTasks.push(entry.duration);
        }
      }).observe({ type: 'longtask', buffered: false });
    }
  });
}

async function runPageNav(
  page: Page,
  kind: 'forward' | 'backward',
  title: string,
  waitFinish: boolean
): Promise<number> {
  return page.evaluate(
    async ({ k, t, wait }) => {
      const state = window.__navPerfRecorder;
      const content = document.getElementById('screen');
      if (state === undefined || content === null) {
        throw new Error('missing nav perf harness');
      }
      state.generation += 1;
      const token = state.generation;
      if (state.active !== null) {
        state.active.skipTransition();
        state.active = null;
      }
      document.documentElement.dataset['navTransition'] = k;
      let updateMs = 0;
      const vt = document.startViewTransition(() => {
        const t0 = performance.now();
        const fragment = document.createDocumentFragment();
        const heading = document.createElement('h1');
        heading.textContent = t;
        fragment.appendChild(heading);
        for (let i = 0; i < 24; i += 1) {
          const card = document.createElement('div');
          card.className = 'card';
          card.textContent = `${t} item ${String(i)}`;
          fragment.appendChild(card);
        }
        content.replaceChildren(fragment);
        updateMs = performance.now() - t0;
      });
      state.active = vt;
      void vt.ready.catch(() => undefined);
      const done = vt.finished
        .catch(() => undefined)
        .finally(() => {
          if (state.generation === token) {
            state.active = null;
            delete document.documentElement.dataset['navTransition'];
          }
        });
      await vt.updateCallbackDone.catch(() => undefined);
      if (wait) await done;
      return updateMs;
    },
    { k: kind, t: title, wait: waitFinish }
  );
}

async function finishRecorder(page: Page): Promise<{
  readonly p95FrameMs: number;
  readonly maxFrameMs: number;
  readonly framesOver50Ms: number;
  readonly maxLongTaskMs: number;
  readonly stuckNavTransitionAttr: boolean;
}> {
  return page.evaluate(async () => {
    const state = window.__navPerfRecorder;
    if (state === undefined) throw new Error('missing nav perf recorder');
    await new Promise<void>((resolveWait) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolveWait()))
    );
    state.recording = false;
    const gaps = state.frames
      .slice(1)
      .map((ts, idx) => ts - (state.frames[idx] ?? ts));
    const sorted = [...gaps].sort((a, b) => a - b);
    const p95Index = Math.min(
      sorted.length - 1,
      Math.floor(sorted.length * 0.95)
    );
    return {
      p95FrameMs: sorted[p95Index] ?? 0,
      maxFrameMs: sorted.at(-1) ?? 0,
      framesOver50Ms: gaps.filter((gap) => gap > 50).length,
      maxLongTaskMs: state.longTasks.reduce((max, d) => Math.max(max, d), 0),
      stuckNavTransitionAttr:
        document.documentElement.dataset['navTransition'] !== undefined,
    };
  });
}

async function measureInPage(page: Page): Promise<NavTransitionPerfReport> {
  await installRecorder(page);
  const forwardUpdateMs = await runPageNav(page, 'forward', 'Settings', true);
  const backwardUpdateMs = await runPageNav(page, 'backward', 'Spaces', true);
  await runPageNav(page, 'forward', 'Screen A', false);
  await runPageNav(page, 'forward', 'Screen B', false);
  await runPageNav(page, 'backward', 'Spaces', true);
  const metrics = await finishRecorder(page);
  return {
    forwardUpdateMs,
    backwardUpdateMs,
    rapidInterruptedCount: 2,
    ...metrics,
  };
}

export async function runLowEndMobileNavPerf(): Promise<{
  readonly report: NavTransitionPerfReport;
  readonly failures: readonly string[];
}> {
  const motionCssPath = resolve(
    import.meta.dirname,
    '../../ui-root-client-ts/src/motion.css'
  );
  const motionCss = readFileSync(motionCssPath, 'utf8');
  const browser = await chromium.launch({
    executablePath: chromeExecutable(),
    args: ['--no-sandbox'],
  });
  try {
    const context = await browser.newContext({
      viewport: {
        width: LOW_END_MOBILE_NAV_BUDGETS.viewportWidth,
        height: LOW_END_MOBILE_NAV_BUDGETS.viewportHeight,
      },
      reducedMotion: 'no-preference',
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', {
      rate: LOW_END_MOBILE_NAV_BUDGETS.cpuThrottleRate,
    });
    await page.setContent(harnessHtml(motionCss), { waitUntil: 'load' });
    const report = await measureInPage(page);
    return { report, failures: evaluateNavTransitionPerf(report) };
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const { report, failures } = await runLowEndMobileNavPerf();
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}
