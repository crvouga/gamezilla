import { expect, type Page, type TestInfo, test } from '@playwright/test';
import axe from 'axe-core';
import { verifySharedSwipeCapture } from '../light-cycles-pointer';
import { verifyStoryScenario } from '../verify-story-scenario';
import { contrastStacks } from './contrast';
import { measureSteering, STEERING_TRIALS } from './measure';
import { measureMotion } from './motion';
import { profileMotion } from './profile';
import { logEvidence, longTasks, percentile } from './summary';
import { sharedNativeTouch } from './touch';

test.use({
  video: { mode: 'on', size: { width: 1440, height: 1024 } },
  trace: 'on',
});

const screens = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const variants = ['duel-steering', 'steer-up', 'quad-steering'] as const;

// Evidence runs with motion as a person without a reduced-motion preference
// sees it: the config defaults every page to reduced motion for stable
// screenshots, and each story URL sets the `motion` global to `system`.
// Storybook's highlight addon is harness, not product: on every DOM change
// it rescans every element's computed style, so it is kept from starting
// and its cost never counts as the board's.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    (
      globalThis as { __STORYBOOK_HIGHLIGHT_INITIALIZED?: boolean }
    ).__STORYBOOK_HIGHLIGHT_INITIALIZED = true;
  });
});

async function openArena(page: Page, story: string) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.goto(
    `/iframe.html?id=screens-games-light-cycles-stage--${story}&viewMode=story&globals=motion:system`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function accessibility(page: Page, info: TestInfo) {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(async () => {
    const browser = window as unknown as { axe: typeof axe };
    return browser.axe.run('#storybook-root');
  });
  await info.attach('accessibility.json', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });
  logEvidence('AXE', {
    test: info.title,
    violations: results.violations.map((item) => [
      item.id,
      item.impact,
      item.nodes.length,
    ]),
    incomplete: results.incomplete.map((item) => [
      item.id,
      item.nodes.length,
      [
        ...new Set(
          item.nodes.flatMap((node) =>
            node.any.map((check) => {
              const data = check.data as { messageKey?: unknown } | null;
              return typeof data?.messageKey === 'string'
                ? data.messageKey
                : check.id;
            })
          )
        ),
      ],
    ]),
    passes: results.passes.length,
  });
  logEvidence('CONTRAST', {
    test: info.title,
    stacks: await contrastStacks(page, results),
  });
  expect(
    results.violations.filter(
      (violation) =>
        violation.impact === 'serious' || violation.impact === 'critical'
    )
  ).toEqual([]);
}

for (const screen of screens) {
  for (const variant of variants) {
    test(`storybook integration: light-cycles evidence ${variant} ${screen.width} dark`, async ({
      page,
    }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize(screen);
      const cpuRate = screen.width === 390 ? 4 : 1;
      await openArena(page, variant);
      await capture(page, info, 'before-input');
      const arena = await page
        .getByTestId('game-session-board-arena')
        .boundingBox();
      if (!arena) throw new Error('Arena missing from viewport audit');
      expect(arena.x).toBeGreaterThanOrEqual(0);
      expect(arena.x + arena.width).toBeLessThanOrEqual(screen.width);
      expect(arena.y + arena.height).toBeLessThanOrEqual(screen.height);
      const measurements = await measureSteering(page, cpuRate);
      expect(measurements.inputToPaintMs).toHaveLength(6 * STEERING_TRIALS);
      // regression: player-chip-grows-when-a-badge-appears — a seat going
      // Out during play must not move the arena.
      const settled = await page
        .getByTestId('game-session-board-arena')
        .boundingBox();
      expect(Math.abs((settled?.y ?? 0) - arena.y)).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs((settled?.height ?? 0) - arena.height)
      ).toBeLessThanOrEqual(0.5);
      logEvidence('TIMING', {
        test: info.title,
        kind: 'keyboard',
        cpuRate,
        inputToPaintMs: {
          p50: percentile(measurements.inputToPaintMs, 0.5),
          p95: percentile(measurements.inputToPaintMs, 0.95),
          max: percentile(measurements.inputToPaintMs, 1),
        },
        frameP95Ms: percentile(measurements.frameMs, 0.95),
        longTasks: longTasks(measurements.longTasksMs),
      });
      await info.attach('responsiveness.json', {
        body: JSON.stringify(
          {
            variant,
            screen,
            cpuRate,
            samples: measurements,
            limits:
              'Four fresh six-input trials (24 inputs). Storybook loading and axe run at normal CPU; only the input window uses the recorded CPU rate. Deterministic production-step fixture. Event dispatch to second animation frame is a paint-opportunity bound, not physical display latency. No live network or continuous simulation claim. CPU throttling is not a physical low-end phone.',
          },
          null,
          2
        ),
        contentType: 'application/json',
      });
      await capture(page, info, 'after-input');
      await accessibility(page, info);
      expect(errors).toEqual([]);
    });
  }
}

for (const state of [
  'countdown',
  'crashed',
  'round-over',
  'finished',
  'watching',
  'reconnecting',
  'riding-elsewhere',
  'unreadable',
  'collision-through-next-round',
  'resumed-steering',
  'shared-keyboard',
]) {
  // The phone size keeps its original title; tablet and desktop add theirs.
  for (const screen of [null, screens[1], screens[2]]) {
    const size = screen === null ? '' : ` ${screen.width}`;
    test(`storybook integration: light-cycles evidence ${state} dark${size}`, async ({
      page,
    }, info) => {
      if (screen !== null) await page.setViewportSize(screen);
      await openArena(page, state);
      await capture(page, info, state);
      await accessibility(page, info);
    });
  }
}

test('storybook integration: light-cycles evidence desktop mouse drag steers', async ({
  page,
}, info) => {
  await page.setViewportSize(screens[2]);
  await openArena(page, 'duel-steering');
  const arena = page.getByTestId('game-session-board-arena');
  const bounds = await arena.boundingBox();
  if (!bounds) throw new Error('Missing desktop arena');
  const rider = page.getByTestId('game-session-board-arena-rider-0');
  await capture(page, info, 'before-drag');
  const x = bounds.x + bounds.width * 0.5;
  const y = bounds.y + bounds.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 60, { steps: 6 });
  await page.mouse.up();
  await expect(rider).toHaveAttribute('data-next', 'up');
  await capture(page, info, 'after-drag');
  await accessibility(page, info);
});

test('storybook integration: light-cycles evidence shared native pointer', async ({
  page,
}, info) => {
  await verifySharedSwipeCapture(page);
  await capture(page, info, 'shared-pointer');
  await accessibility(page, info);
});

test('storybook integration: light-cycles evidence simultaneous native touch', async ({
  page,
}, info) => {
  await openArena(page, 'shared-swipe');
  await capture(page, info, 'before-touch');
  await sharedNativeTouch(page);
  await capture(page, info, 'after-touch');
  await accessibility(page, info);
});

test('storybook integration: light-cycles evidence native Tab focus and first steering key', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openArena(page, 'duel-steering');
  const arena = page.getByTestId('game-session-board-arena');
  await expect(arena).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(arena).not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(arena).toBeFocused();
  expect(
    await arena.evaluate((element) => element.matches(':focus-visible'))
  ).toBe(true);
  await capture(page, info, 'keyboard-focus');
  const rider = page.getByTestId('game-session-board-arena-rider-0');
  const x = Number(await rider.getAttribute('data-x'));
  await page.keyboard.press('ArrowRight');
  await expect(rider).toHaveAttribute('data-x', String(x + 1));
  await capture(page, info, 'first-key');
  await accessibility(page, info);
});

// regression: light-cycles-probe-crossed-quad-round-end
// regression: light-cycles-probe-throttled-harness-startup
// regression: light-cycles-frame-sampler-mixed-time-origins
test('storybook integration: light-cycles evidence Quad measures every active input across fresh trials', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openArena(page, 'quad-steering');
  const measurements = await measureSteering(page, 4);
  expect(measurements.inputToPaintMs).toHaveLength(6 * STEERING_TRIALS);
  expect(measurements.frameMs.length).toBeGreaterThan(0);
  expect(measurements.frameMs.every((interval) => interval >= 0)).toBe(true);
});

for (const variant of ['duel', 'trio', 'quad']) {
  for (const cpuRate of [1, 4]) {
    test(`storybook integration: light-cycles evidence sustained ${variant} cpu${cpuRate}`, async ({
      page,
    }, info) => {
      const cdp = await page.context().newCDPSession(page);
      await page.goto(
        `/iframe.html?id=screens-games-light-cycles-stage-motion--${variant}&viewMode=story&globals=motion:system`
      );
      await expect(page.locator('#storybook-root')).toHaveAttribute(
        'data-story-ready',
        'true'
      );
      await capture(page, info, 'motion-start');
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
      await measureMotion(page, info, cpuRate);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await capture(page, info, 'motion-end');
      await accessibility(page, info);
    });
  }
}

for (const variant of ['trio', 'quad']) {
  test(`storybook integration: light-cycles evidence main-thread profile ${variant} cpu4`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const cdp = await page.context().newCDPSession(page);
    await page.goto(
      `/iframe.html?id=screens-games-light-cycles-stage-motion--${variant}&viewMode=story&globals=motion:system`
    );
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-story-ready',
      'true'
    );
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await profileMotion(page, cdp, info, 60);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  });
}

for (const screen of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  for (const story of [
    'screens-games-light-cycles-stage-variants--duel-riding',
    'screens-games-light-cycles-stage-variants--duel-watching',
    'games-shared-game-tile--light-cycles-artwork',
  ]) {
    test(`storybook integration: light-cycles artwork review ${story} ${screen.width}`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await verifyStoryScenario(page, story, {
        ...screen,
        globals: {},
        suffix: '',
      });
      const board = page.locator('[data-component="TrailArena"]');
      if (story.startsWith('screens-games-')) {
        await expect(board).toBeInViewport({ ratio: 1 });
        const drawing = board.locator(':scope > svg');
        await expect(drawing).toBeVisible();
        await drawing.screenshot({ path: info.outputPath('arena.png') });
      } else {
        const icons = page.locator(
          '[data-component="GameTile"][data-motif="trails"]'
        );
        await expect(icons).toHaveCount(4);
        for (const icon of await icons.all()) {
          await expect(icon).toBeInViewport({ ratio: 1 });
          const size = await icon.getAttribute('data-size');
          await icon.screenshot({ path: info.outputPath(`icon-${size}.png`) });
        }
      }
      expect(
        await page
          .locator('#storybook-root')
          .evaluate((root) => root.scrollWidth)
      ).toBeLessThanOrEqual(screen.width);
      await capture(page, info, 'light-cycles-artwork-review');
    });
  }
}
