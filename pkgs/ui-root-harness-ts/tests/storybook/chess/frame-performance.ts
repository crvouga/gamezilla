// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import { openChessStory, squareCenter } from './evidence';

type Recorder = {
  frames: number[];
  longTasks: number[];
  recording: boolean;
};

declare global {
  var __chessRecorder: Recorder | undefined;
}

type Viewport = { width: number; height: number };

async function startRecording(page: Page) {
  await page.evaluate(() => {
    const recorder: Recorder = { frames: [], longTasks: [], recording: true };
    window.__chessRecorder = recorder;
    const nextFrame = () =>
      new Promise<number>((resolve) => requestAnimationFrame(resolve));
    const recordFrames = async () => {
      const maxFrames = 100_000;
      for (let frame = 0; frame < maxFrames; frame++) {
        const time = await nextFrame();
        if (!recorder.recording) return;
        recorder.frames.push(time);
      }
    };
    void recordFrames();
    new PerformanceObserver((list) => {
      if (recorder.recording)
        recorder.longTasks.push(
          ...list.getEntries().map((entry) => entry.duration)
        );
    }).observe({ type: 'longtask', buffered: false });
  });
}

async function stopRecording(page: Page) {
  return page.evaluate(() => {
    const recorder = window.__chessRecorder;
    if (!recorder) throw new Error('Missing recorder');
    recorder.recording = false;
    const gaps = recorder.frames
      .slice(1)
      .map((time, index) => time - (recorder.frames[index] ?? time));
    const sorted = [...gaps].sort((a, b) => a - b);
    return {
      frames: recorder.frames.length,
      medianFrameMs: sorted[Math.floor(sorted.length / 2)] ?? null,
      p95FrameMs: sorted[Math.floor(sorted.length * 0.95)] ?? null,
      maxFrameMs: sorted.at(-1) ?? null,
      framesOver50Ms: gaps.filter((gap) => gap > 50).length,
      longTasks: recorder.longTasks,
    };
  });
}

async function measureSelection(page: Page) {
  return page.evaluate(async () => {
    const source = document.querySelector<HTMLElement>('[data-square="f3"]');
    if (!source) throw new Error('Missing f3');
    const press = (key: string) =>
      source.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      );
    const frames = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    let reached = 0;
    const atDocument = (event: KeyboardEvent) => {
      reached = performance.now();
      event.stopPropagation();
    };
    document.addEventListener('keydown', atDocument);
    source.focus();
    const samples: { synchronousMs: number; twoFramesMs: number }[] = [];
    let selected = true;
    for (let index = 0; index < 8; index += 1) {
      const start = performance.now();
      press('Enter');
      const synchronousMs = reached - start;
      await frames();
      samples.push({ synchronousMs, twoFramesMs: performance.now() - start });
      selected &&= source.getAttribute('aria-pressed') === 'true';
      press('Escape');
      await frames();
    }
    document.removeEventListener('keydown', atDocument);
    return { samples, selected };
  });
}

async function measureDrag(page: Page) {
  const from = await squareCenter(page, 'f3');
  const away = await squareCenter(page, 'e5');
  await startRecording(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(away.x, away.y, { steps: 30 });
  await page.mouse.move(from.x, from.y, { steps: 30 });
  await page.mouse.up();
  const drag = await stopRecording(page);
  await expect(
    page.getByRole('button', { name: /^f3, White knight/ })
  ).toBeAttached();
  return drag;
}

async function waitThroughThreeFrames(): Promise<void> {
  for (let frame = 0; frame < 3; frame += 1) {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
  }
}

async function measureResize(page: Page, viewport: Viewport) {
  await startRecording(page);
  const resizeStart = await page.evaluate(() => performance.now());
  await page.setViewportSize({
    width: viewport.width,
    height: viewport.height - 200,
  });
  await page.evaluate(waitThroughThreeFrames);
  const resizeSettledMs = await page.evaluate(
    (start) => performance.now() - start,
    resizeStart
  );
  await page.setViewportSize(viewport);
  return {
    settledThroughThreeFramesMs: resizeSettledMs,
    ...(await stopRecording(page)),
  };
}

export async function measureChessFrame(page: Page, info: TestInfo) {
  await openChessStory(page, 'screens-games-chess-board--your-turn');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const selection = await measureSelection(page);
  expect(selection.selected).toBe(true);
  const drag = await measureDrag(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Missing viewport');
  const resize = await measureResize(page, viewport);
  await info.attach('frame-performance', {
    body: JSON.stringify(
      {
        story: 'screens-games-chess-board--your-turn',
        cpuThrottle: 4,
        selection,
        drag,
        resize,
        limits:
          'Full game screen in Storybook, desktop Chromium with 4x CPU emulation. Selection is synthetic keyboard events; drag is a Playwright mouse drag returning to its square; resize shrinks the viewport by 200px. Storybook overhead excluded: the highlight addon is disabled before navigation, and keydown stops at the document bubble phase so the preview does not forward it to the manager. Not field INP or a physical device.',
      },
      null,
      2
    ),
    contentType: 'application/json',
  });
  await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await session.detach();
}
