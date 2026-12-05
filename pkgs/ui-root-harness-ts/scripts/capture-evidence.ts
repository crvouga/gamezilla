// @io-wall-ok network filesystem process

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  CHROME_FOR_TESTING_TOOL,
  chromeForTestingBinary,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-for-testing';
import { type Browser, chromium, type Page } from '@playwright/test';
import axe from 'axe-core';
import { EVIDENCE_SHOTS, type EvidenceShot, VIEWPORTS } from './evidence-shots';
import { EVIDENCE_VIDEOS } from './evidence-videos';

const { values } = parseArgs({
  options: {
    phase: { type: 'string', default: 'after' },
    base: { type: 'string', default: 'http://127.0.0.1:6116' },
    out: {
      type: 'string',
      default: resolve(import.meta.dirname, '../../../.cache/evidence'),
    },
    only: { type: 'string' },
    videos: { type: 'boolean', default: false },
    shots: { type: 'boolean', default: true },
  },
});

const base = values.base;
const root = resolve(values.out);
const phaseDir = join(root, values.phase);
mkdirSync(phaseDir, { recursive: true });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function storyIdsOf(index: unknown): Set<string> {
  const entries = isRecord(index) ? index['entries'] : undefined;
  if (!isRecord(entries)) throw new Error('Storybook index has no entries');
  return new Set(
    Object.entries(entries)
      .filter(([, entry]) => isRecord(entry) && entry['type'] === 'story')
      .map(([id]) => id)
  );
}

async function storyIds(): Promise<Set<string>> {
  const response = await fetch(`${base}/index.json`);
  return storyIdsOf(await response.json());
}

export async function openStory(page: Page, story: string): Promise<void> {
  await page.goto(`${base}/iframe.html?id=${story}&viewMode=story`);
  await page
    .locator('#storybook-root[data-story-ready="true"]')
    .waitFor({ timeout: 30_000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

type AxeSummary = { id: string; impact: string | null; nodes: number };

declare global {
  interface Window {
    axe: typeof axe;
  }
}

async function scan(page: Page): Promise<AxeSummary[]> {
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async () => {
    const result = await window.axe.run(
      document.querySelector('#storybook-root') ?? document.body
    );
    return result.violations.map((item) => ({
      id: item.id,
      impact: item.impact ?? null,
      nodes: item.nodes.length,
    }));
  });
}

async function captureShot(
  browser: Browser,
  shot: EvidenceShot,
  viewport: keyof typeof VIEWPORTS
): Promise<AxeSummary[] | null> {
  const context = await browser.newContext({
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  try {
    await openStory(page, shot.story);
    if (shot.prepare) await shot.prepare(page);
    await page.screenshot({
      path: join(phaseDir, `${shot.name}-${viewport}.png`),
      animations: 'disabled',
    });
    return shot.axe ? await scan(page) : null;
  } finally {
    await context.close();
  }
}

async function captureShots(browser: Browser, ids: Set<string>) {
  const missing: string[] = [];
  const axeReport: Record<string, AxeSummary[]> = {};
  const selected = EVIDENCE_SHOTS.filter(
    (shot) => values.only === undefined || shot.name.includes(values.only)
  );
  for (const shot of selected) {
    if (!ids.has(shot.story)) {
      missing.push(`${shot.name} (${shot.story})`);
      continue;
    }
    for (const viewport of shot.viewports) {
      const violations = await captureShot(browser, shot, viewport);
      if (violations) axeReport[`${shot.name}-${viewport}`] = violations;
      process.stdout.write(`shot ${shot.name}-${viewport}\n`);
    }
  }
  writeFileSync(join(phaseDir, 'axe.json'), JSON.stringify(axeReport, null, 2));
  writeFileSync(
    join(phaseDir, 'missing.json'),
    JSON.stringify(missing, null, 2)
  );
  process.stdout.write(`missing ${missing.length}: ${missing.join(', ')}\n`);
}

async function captureVideos(browser: Browser, ids: Set<string>) {
  const videoDir = join(root, 'videos');
  mkdirSync(videoDir, { recursive: true });
  for (const video of EVIDENCE_VIDEOS) {
    if (values.only !== undefined && !video.name.includes(values.only))
      continue;
    if (!ids.has(video.story)) {
      process.stdout.write(`video ${video.name} skipped: no ${video.story}\n`);
      continue;
    }
    const size = VIEWPORTS[video.viewport];
    const context = await browser.newContext({
      viewport: size,
      recordVideo: { dir: videoDir, size },
    });
    const page = await context.newPage();
    await openStory(page, video.story);
    await video.play(page, { base });
    const recorded = page.video();
    await context.close();
    await recorded?.saveAs(join(videoDir, `${video.name}.webm`));
    await recorded?.delete();
    process.stdout.write(`video ${video.name}\n`);
  }
}

function pinnedChrome(): string | undefined {
  const selected = spawnSync('mise', ['where', CHROME_FOR_TESTING_TOOL], {
    encoding: 'utf8',
  });
  const directory = selected.stdout?.trim();
  if (selected.status !== 0 || !directory) return undefined;
  const executable = chromeForTestingBinary(directory);
  return existsSync(executable) ? executable : undefined;
}

const executablePath = pinnedChrome();
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const ids = await storyIds();
  if (values.shots) await captureShots(browser, ids);
  if (values.videos) await captureVideos(browser, ids);
} finally {
  await browser.close();
}
