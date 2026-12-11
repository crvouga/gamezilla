// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import type { Result } from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { isSeriousViolation, messageKeyOf, runStoryAxe } from '../story-axe';

export async function openChessStory(
  page: Page,
  id: string,
  motion: 'reduced' | 'system' = 'reduced'
) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.addInitScript(() => {
    Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
  });
  await page.goto(
    `/iframe.html?id=${id}&viewMode=story&globals=motion:${motion}`
  );
  try {
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-story-ready',
      'true'
    );
    await expect(page.locator('#storybook-root')).not.toHaveAttribute(
      'data-story-status',
      'error'
    );
  } catch (error) {
    throw new Error(
      `chess-geometry ${id} ${JSON.stringify(await boardGeometry(page))}`,
      { cause: error }
    );
  }
  await page.evaluate(() => document.fonts.ready);
}

export async function boardGeometry(page: Page) {
  return page.evaluate(async () => {
    const root = document.querySelector('#storybook-root');
    const square = document.querySelector<HTMLElement>('button[data-square]');
    const chain = [];
    let node: HTMLElement | null = square;
    for (let depth = 0; node && depth < 24; depth++) {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      chain.push({
        tag: node.tagName.toLowerCase(),
        component: node.dataset['component'] ?? null,
        className: node.className.slice(0, 60),
        box: [box.left, box.top, box.width, box.height].map(Math.round),
        padding: style.padding,
        border: style.borderWidth,
        overflow: `${style.overflowX}/${style.overflowY}`,
        room: style.getPropertyValue('--game-board-room'),
        stageRoom: style.getPropertyValue('--game-stage-room'),
        fit: style.getPropertyValue('--game-board-fit'),
        scroll: [node.scrollWidth, node.scrollHeight, node.clientWidth],
      });
      node = node.parentElement;
    }
    const stage = square?.closest<HTMLElement>('[data-game-board-stage]');
    const content = stage?.querySelector<HTMLElement>(
      '[data-game-board-content]'
    );
    const trials = [];
    let afterResize: string | undefined;
    if (stage && content) {
      window.dispatchEvent(new Event('resize'));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      afterResize = stage.style.getPropertyValue('--game-board-room');
      const prior = stage.style.getPropertyValue('--game-board-room');
      for (const width of [325, 315, 314, 300, 286, 200]) {
        stage.style.setProperty('--game-board-room', `${width}px`);
        trials.push({
          width,
          drawn: [content.offsetWidth, content.offsetHeight],
          maxWidth: getComputedStyle(content).maxWidth,
        });
      }
      if (prior) stage.style.setProperty('--game-board-room', prior);
      else stage.style.removeProperty('--game-board-room');
    }
    return {
      trials,
      afterResize,
      viewport: [innerWidth, innerHeight],
      error: root?.getAttribute('data-story-error') ?? null,
      chain,
    };
  });
}

export async function captureChessState(
  page: Page,
  info: TestInfo,
  name: string
) {
  await info.attach(name, {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
  const result = await auditChessState(page);
  await info.attach(`${name}-accessibility`, {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  expect(result.violations.filter(isSeriousViolation)).toEqual([]);
}

async function auditChessState(page: Page) {
  const report = await runStoryAxe(page);
  const contrast = await contrastDiagnostics(page, report.incomplete);
  return {
    violations: report.violations,
    incomplete: summarizeIncomplete(report.incomplete),
    contrast,
    passes: report.passes.map((rule) => rule.id),
  };
}

function summarizeIncomplete(rules: readonly Result[]) {
  return rules.map((rule) => ({
    id: rule.id,
    impact: rule.impact,
    nodeCount: rule.nodes.length,
    messageKeys: [
      ...new Set(
        rule.nodes.flatMap((node) =>
          [...node.any, ...node.all, ...node.none].map(
            (check) => messageKeyOf(check.data) ?? check.id
          )
        )
      ),
    ],
    targets: rule.nodes.slice(0, 20).map((node) => node.target),
  }));
}

async function contrastDiagnostics(page: Page, rules: readonly Result[]) {
  const nodes = rules
    .filter((rule) => rule.id === 'color-contrast')
    .flatMap((rule) => rule.nodes)
    .slice(0, 12);
  const selectors = nodes.map((node) => String(node.target[0] ?? ''));
  const stacks = await page.evaluate(inspectContrastSelectors, selectors);
  return nodes.map((node, index) => ({
    ...stacks[index],
    messageKey: messageKeyOf(node.any[0]?.data),
  }));
}

function inspectContrastSelectors(selectors: string[]) {
  const componentOf = (element: Element) =>
    element instanceof HTMLElement || element instanceof SVGElement
      ? (element.dataset['component'] ?? null)
      : null;
  return selectors.map((selector) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return { selector, missing: true };
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const stack = document
      .elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      .slice(0, 6)
      .map((under) => {
        const look = getComputedStyle(under);
        return {
          tag: under.tagName.toLowerCase(),
          component: componentOf(under),
          background: look.backgroundColor,
          backgroundImage: look.backgroundImage === 'none' ? null : 'set',
          opacity: look.opacity,
        };
      });
    return {
      selector,
      color: style.color,
      background: style.backgroundColor,
      stack,
    };
  });
}

export async function squareCenter(page: Page, square: string) {
  const bounds = await page.locator(`[data-square="${square}"]`).boundingBox();
  if (!bounds) throw new Error(`Missing square ${square}`);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

type InputSample = {
  synchronousMs: number;
  inputThroughTwoFramesMs: number;
  longTasks: number[];
  selected: string | null;
};

export async function measureChessInput(page: Page, info: TestInfo) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const sampled = await sampleChessSelection(page);
  const measurements = summarizeChessInput(sampled);
  await info.attach('input-performance', {
    body: JSON.stringify(
      {
        ...measurements,
        cpuThrottle: 4,
        limits: CHESS_INPUT_LIMITS,
      },
      null,
      2
    ),
    contentType: 'application/json',
  });
  expect(measurements.selected).toBe('true');
  await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await session.detach();
}

const CHESS_INPUT_LIMITS =
  'Synthetic keyboard event through two animation frames; desktop CPU emulation, not a physical mobile device or field INP. Eight selection samples per viewport/theme (first cold), each cancelled with Escape; two-frame time includes frame alignment. Storybook overhead excluded: the highlight addon is disabled before navigation, and keydown stops at the document bubble phase so the preview does not forward it to the manager; synchronous time ends at that document listener.';

async function sampleChessSelection(page: Page) {
  return page.evaluate(async () => {
    const source = document.querySelector<HTMLElement>('[data-square="e2"]');
    if (!source) throw new Error('Missing e2');
    const press = (key: string) =>
      source.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      );
    const frames = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    const samples: {
      synchronousMs: number;
      inputThroughTwoFramesMs: number;
      longTasks: number[];
      selected: string | null;
    }[] = [];
    let reached = 0;
    const atDocument = (event: KeyboardEvent) => {
      reached = performance.now();
      event.stopPropagation();
    };
    document.addEventListener('keydown', atDocument);
    source.focus();
    for (let index = 0; index < 8; index += 1) {
      const longTasks: number[] = [];
      const observer = new PerformanceObserver((list) => {
        longTasks.push(...list.getEntries().map((entry) => entry.duration));
      });
      observer.observe({ type: 'longtask', buffered: false });
      const start = performance.now();
      press('Enter');
      const synchronousMs = reached - start;
      await frames();
      const inputThroughTwoFramesMs = performance.now() - start;
      longTasks.push(...observer.takeRecords().map((entry) => entry.duration));
      observer.disconnect();
      samples.push({
        synchronousMs,
        inputThroughTwoFramesMs,
        longTasks,
        selected: source.getAttribute('aria-pressed'),
      });
      press('Escape');
      await frames();
    }
    press('Enter');
    await frames();
    document.removeEventListener('keydown', atDocument);
    return {
      samples,
      finalPressed: source.getAttribute('aria-pressed'),
    };
  });
}

function summarizeChessInput(sampled: {
  samples: InputSample[];
  finalPressed: string | null;
}) {
  const { samples } = sampled;
  const sorted = samples
    .map((sample) => sample.inputThroughTwoFramesMs)
    .sort((a, b) => a - b);
  return {
    samples,
    coldTwoFramesMs: samples[0]?.inputThroughTwoFramesMs ?? null,
    medianTwoFramesMs: sorted[Math.floor(sorted.length / 2)] ?? null,
    maxTwoFramesMs: sorted.at(-1) ?? null,
    selected:
      samples.every((sample) => sample.selected === 'true') &&
      sampled.finalPressed === 'true'
        ? 'true'
        : 'false',
  };
}
