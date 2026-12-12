// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import type { Result } from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { isSeriousViolation, messageKeyOf, runStoryAxe } from '../story-axe';
import { recordGeometry } from './geometry-evidence';
import { retainEvidence } from './retained-evidence';

type EvidenceSample = {
  kind: string;
  duration: number;
  startTime: number;
  key?: string;
  blockingDuration?: number;
  styleAndLayoutMs?: number;
  scripts?: {
    source: string;
    invoker: string;
    duration: number;
    forcedStyleAndLayoutMs: number;
  }[];
};

declare global {
  var wordTilesSamples: EvidenceSample[] | undefined;
}

export async function observeInput(page: Page): Promise<void> {
  await page.addInitScript(createEvidenceSamples);
  await page.addInitScript(observeLongTasks);
  await page.addInitScript(observeLongAnimationFrames);
  await page.addInitScript(observeInputFrames);
}

function createEvidenceSamples(): void {
  Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
  Object.defineProperty(window, 'onkeydown', {
    configurable: true,
    get: () => null,
    set: () => undefined,
  });
  wordTilesSamples = [
    {
      kind: 'phase:loading-and-story-play',
      duration: 0,
      startTime: performance.now(),
    },
  ];
}

function observeLongTasks(): void {
  const samples = wordTilesSamples;
  if (!samples) throw new Error('Word tiles evidence was not created');
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      samples.push({
        kind: entry.entryType,
        duration: entry.duration,
        startTime: entry.startTime,
      });
  }).observe({ type: 'longtask', buffered: true });
}

function observeLongAnimationFrames(): void {
  const samples = wordTilesSamples;
  if (!samples) throw new Error('Word tiles evidence was not created');
  type AnimationFrame = PerformanceEntry & {
    blockingDuration: number;
    styleAndLayoutStart: number;
    scripts: {
      sourceURL: string;
      invoker: string;
      duration: number;
      forcedStyleAndLayoutDuration: number;
    }[];
  };
  const isAnimationFrame = (entry: PerformanceEntry): entry is AnimationFrame =>
    'blockingDuration' in entry &&
    'styleAndLayoutStart' in entry &&
    'scripts' in entry &&
    Array.isArray(entry.scripts);
  if (!PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))
    return;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries().filter(isAnimationFrame))
      samples.push({
        kind: 'long-animation-frame',
        duration: entry.duration,
        startTime: entry.startTime,
        blockingDuration: entry.blockingDuration,
        styleAndLayoutMs:
          entry.startTime + entry.duration - entry.styleAndLayoutStart,
        scripts: entry.scripts.map((script) => ({
          source: script.sourceURL.replace(/^.*\//, '') || '(inline)',
          invoker: script.invoker,
          duration: script.duration,
          forcedStyleAndLayoutMs: script.forcedStyleAndLayoutDuration,
        })),
      });
  }).observe({ type: 'long-animation-frame', buffered: true });
}

function observeInputFrames(): void {
  const samples = wordTilesSamples;
  if (!samples) throw new Error('Word tiles evidence was not created');
  for (const kind of ['pointerup', 'keydown']) {
    document.addEventListener(
      kind,
      (event) => {
        if (!event.isTrusted) return;
        const start = performance.now();
        requestAnimationFrame(() => {
          samples.push({
            kind: `${kind}-to-frame`,
            duration: performance.now() - start,
            startTime: start,
            ...(event instanceof KeyboardEvent ? { key: event.key } : {}),
          });
        });
      },
      { capture: true }
    );
  }
}

export async function markEvidencePhase(
  page: Page,
  phase: string
): Promise<void> {
  await page.evaluate((name) => {
    wordTilesSamples?.push({
      kind: `phase:${name}`,
      duration: 0,
      startTime: performance.now(),
    });
  }, phase);
}

export async function openStory(page: Page, story: string): Promise<void> {
  await page.mouse.move(0, 0);
  await page.goto(
    `/iframe.html?id=screens-games-word-tiles-board--${story}&viewMode=story&globals=motion:system`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await expect(page.locator('#storybook-root')).not.toHaveAttribute(
    'data-story-status',
    'error'
  );
  await page.evaluate(() => document.fonts.ready);
  await markEvidencePhase(page, 'ready');
}

export async function recordEvidence(
  page: Page,
  info: TestInfo
): Promise<void> {
  await markEvidencePhase(page, 'evidence-capture');
  await recordGeometry(page, info);
  await retainEvidence(info, 'viewport.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await retainEvidence(info, 'board.png', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const samples = await page.evaluate(() => wordTilesSamples ?? []);
  await retainEvidence(info, 'input-and-long-tasks.json', {
    body: JSON.stringify(
      {
        samples,
        limits:
          'Input-to-next-animation-frame proxy, not display presentation latency. Named task timings include Playwright auto-wait/scroll, asserted DOM state and two animation frames; not pure input latency. Desktop Chromium emulation; shared hosted CPU, not physical Android. Storybook highlight addon disabled and the preview window.onkeydown manager forwarding neutralised before navigation; other Storybook preview listeners remain. Attribute timestamped long tasks to phase intervals; long-animation-frame entries name the scripts in each frame (source file and invoker) and its style-and-layout time, separating product work from Storybook and Playwright injected scripts; loading includes Storybook play. Audit and capture work are separate phases.',
      },
      null,
      2
    ),
    contentType: 'application/json',
  });
}

export async function auditAccessibility(
  page: Page,
  info: TestInfo
): Promise<void> {
  await markEvidencePhase(page, 'accessibility-audit');
  const result = await runStoryAxe(page);
  await retainEvidence(info, 'contrast-diagnostic.json', {
    body: JSON.stringify(await contrastDiagnostic(page, result.incomplete)),
    contentType: 'application/json',
  });
  await retainEvidence(info, 'accessibility.json', {
    body: JSON.stringify(
      { violations: result.violations, incomplete: result.incomplete },
      null,
      2
    ),
    contentType: 'application/json',
  });
  expect(result.violations.filter(isSeriousViolation)).toEqual([]);
}

async function contrastDiagnostic(
  page: Page,
  incomplete: readonly Result[]
): Promise<unknown> {
  const nodes = incomplete
    .filter((rule) => rule.id === 'color-contrast')
    .flatMap((rule) => rule.nodes);
  const sample = nodes.slice(0, 12).map((node) => ({
    target: String(node.target[0]),
    reasons: node.any.map((check) => messageKeyOf(check.data) ?? null),
  }));
  const details = await page.evaluate(
    inspectContrastTargets,
    sample.map((entry) => entry.target)
  );
  return {
    nodes: nodes.length,
    reasons: countReasons(nodes),
    sample: sample.map((entry, index) => ({ ...entry, ...details[index] })),
    limits:
      'First 12 incomplete contrast nodes only; hit stack at box centre. Diagnostic, not a contrast pass.',
  };
}

function countReasons(nodes: Result['nodes']): Record<string, number> {
  const reasons: Record<string, number> = {};
  for (const node of nodes)
    for (const check of [...node.any, ...node.all, ...node.none]) {
      const key = messageKeyOf(check.data) ?? check.message;
      reasons[key] = (reasons[key] ?? 0) + 1;
    }
  return reasons;
}

function inspectContrastTargets(targets: string[]) {
  const componentOf = (element: Element) =>
    element instanceof HTMLElement || element instanceof SVGElement
      ? (element.dataset['component'] ?? null)
      : null;
  return targets.map((target) => {
    const element = document.querySelector<HTMLElement>(target);
    if (!element) return { target, missing: true };
    const rect = element.getBoundingClientRect();
    const css = getComputedStyle(element);
    const stack = document
      .elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      .slice(0, 6)
      .map((hit) => ({
        tag: hit.tagName,
        component: componentOf(hit),
        background: getComputedStyle(hit).backgroundColor,
        backgroundImage: getComputedStyle(hit).backgroundImage.slice(0, 80),
        position: getComputedStyle(hit).position,
      }));
    return {
      target,
      text: element.textContent.trim().slice(0, 40),
      color: css.color,
      background: css.backgroundColor,
      box: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      stack,
    };
  });
}
