import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  auditAccessibility,
  observeInput,
  openStory,
  recordEvidence,
} from './evidence';
import { playWord } from './native-input';
import { retainEvidence } from './retained-evidence';

test.use({ video: 'retain-on-failure', trace: 'retain-on-failure' });
test.beforeEach(async ({ page }) => observeInput(page));
test.afterEach(async ({ page }, info) => recordEvidence(page, info));

const stories = [
  'opening',
  'your-turn',
  'three-players',
  'four-players',
  'watching',
  'waiting-for-opponent',
  'game-over',
  'checking-words',
  'word-list-unavailable',
  'unreadable',
  'place-a-word',
  'assign-a-blank',
  'recall-and-restore',
  'recover-and-submit',
  'accepted-pass',
  'accepted-exchange',
  'enlarged-coordinates',
];

test.describe(`word tiles dark`, () => {
  for (const story of stories) {
    test(`storybook integration: word-tiles evidence ${story} dark`, async ({
      page,
    }, info) => {
      await openStory(page, story);
      await auditAccessibility(page, info);
    });
  }
  for (const size of [
    { width: 320, height: 740 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    test(`storybook integration: word-tiles opening dark ${size.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size);
      await openStory(page, 'opening');
      await auditAccessibility(page, info);
    });
  }
});

// regression: game-status-scroll-unreachable
test('storybook integration: word-tiles game status is keyboard reachable after an accepted pass', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'accepted-pass');
  const status = page.getByRole('region', { name: 'Game status' });
  await status.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(status).toBeFocused();
});

for (const input of ['mouse', 'touch', 'keyboard'] as const) {
  test.describe(`native ${input}`, () => {
    test.use({ hasTouch: input === 'touch' });
    for (const players of ['two', 'three', 'four']) {
      test(`storybook integration: word-tiles native ${input} ${players} players`, async ({
        page,
      }, info) => {
        const session = await page.context().newCDPSession(page);
        await retainEvidence(info, 'conditions.json', {
          body: JSON.stringify({
            cpuRate: 4,
            input,
            players,
            viewport: page.viewportSize(),
            motion: 'system',
          }),
          contentType: 'application/json',
        });
        await openStory(page, `${players}-player-match`);
        await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await playWord(page, input);
        await auditAccessibility(page, info);
      });
    }
  });
}

async function fittedDesktop(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStory(page, 'opening');
  return page.evaluate(() => {
    const board = document.querySelector<HTMLElement>(
      '[data-testid="game-session-board"]'
    );
    const rows = Array.from(
      board?.querySelectorAll<HTMLElement>('[data-axis="row"]') ?? []
    );
    return {
      enlarged: board?.dataset['enlarged'],
      overflowing: rows
        .filter((row) => row.scrollWidth > row.clientWidth)
        .map((row) => row.textContent),
    };
  });
}

// regression: word-tiles-fitted-row-label-overflow
test('storybook integration: word-tiles 1440 fitted row labels keep their own gutter', async ({
  page,
}) => {
  const fitted = await fittedDesktop(page);
  expect(fitted.enlarged).toBe('false');
  expect(fitted.overflowing).toEqual([]);
});

// regression: word-tiles-accepted-move-missing-from-record
test('storybook integration: word-tiles an accepted word appears in the move record', async ({
  page,
}) => {
  await openStory(page, 'two-player-match');
  await expect(page.getByTestId('game-session-record')).toContainText(
    'No moves yet.'
  );
  await playWord(page, 'mouse');
  const strip = page.getByTestId('game-session-record');
  await expect(strip).toContainText('CAT');
  await expect(strip).toContainText('10');
  await expect(strip).not.toContainText('No moves yet.');
});

// regression: word-tiles-preview-moves-board
test('storybook integration: word-tiles placing tiles does not move the board', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'two-player-match');
  const region = page.getByRole('region', { name: 'Scrollable word board' });
  const before = await region.boundingBox();
  const rack = page.getByTestId('game-session-board-rack');
  await rack.getByRole('button').nth(0).click();
  await page.getByTestId('game-session-board-cell-g8').click();
  await rack.getByRole('button').nth(1).click();
  await page.getByTestId('game-session-board-cell-h8').click();
  await expect(page.getByTestId('game-session-board-status')).toContainText(
    'Not in the word list: CA'
  );
  const after = await region.boundingBox();
  expect(after?.y).toBe(before?.y);
});

// regression: word-tiles-320-submit-covered
test('word-tiles leaves the submit button above the action bar at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openStory(page, 'opening');
  const submit = await page
    .getByTestId('game-session-board-submit')
    .boundingBox();
  const menu = await page.getByTestId('game-session-resign').boundingBox();
  if (!submit || !menu) throw new Error('Missing a game control');
  expect(submit.y + submit.height).toBeLessThanOrEqual(menu.y);
});

// regression: word-tiles-390-edge-inset
// regression: word-tiles-fixed-stage-full-bleed
test('storybook integration: word-tiles keeps a 16px edge at 390 and 4px only at 320', async ({
  page,
}) => {
  const rackLeft = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await openStory(page, 'two-player-match');
    return (await page.getByTestId('game-session-board-rack').boundingBox())?.x;
  };
  expect(await rackLeft(390, 844)).toBe(16);
  expect(await rackLeft(320, 740)).toBe(4);
});

// regression: word-tiles-desktop-rack-under-opponent
// regression: word-tiles-desktop-board-bounded-by-window-height
test('storybook integration: word-tiles desktop keeps the rack directly below the board and the players beside it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStory(page, 'two-player-match');
  const box = (testId: string) =>
    page
      .getByTestId(testId)
      .first()
      .evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width,
        };
      });
  const board = await box('game-session-board');
  const rack = await box('game-session-board-rack');
  const seat = await box('game-session-seat-near');
  expect(board.width).toBeGreaterThanOrEqual(480);
  expect(rack.top).toBeGreaterThan(board.bottom);
  expect(rack.top - board.bottom).toBeLessThanOrEqual(64);
  expect(seat.left).toBeGreaterThanOrEqual(board.right);
  expect(seat.bottom).toBeLessThanOrEqual(900);
  const history = await page
    .locator('[data-game-slot="history"]')
    .boundingBox();
  if (!history) throw new Error('Missing the move history');
  expect(history.x).toBeGreaterThanOrEqual(board.right);
});

// regression: word-tiles-desktop-tab-order-skips-around
test('storybook integration: word-tiles desktop source order follows the screen: board, rack, then Play word', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStory(page, 'two-player-match');
  const order = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="game-session-board"]');
    const rack = document.querySelector(
      '[data-testid="game-session-board-rack"]'
    );
    const submit = document.querySelector(
      '[data-testid="game-session-board-submit"]'
    );
    if (!board || !rack || !submit) return null;
    const before = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const rackBox = rack.getBoundingClientRect();
    const submitBox = submit.getBoundingClientRect();
    return {
      boardBeforeRack: before(board, rack),
      rackBeforeSubmit: before(rack, submit),
      submitBesideRack:
        submitBox.left >= rackBox.right &&
        submitBox.top < rackBox.bottom &&
        submitBox.bottom > rackBox.top,
    };
  });
  expect(order).toEqual({
    boardBeforeRack: true,
    rackBeforeSubmit: true,
    submitBesideRack: true,
  });
});

// regression: word-tiles-desktop-recovery-button-clipped
test('storybook integration: word-tiles desktop word-list recovery button shows its whole label', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStory(page, 'word-list-unavailable');
  const retry = page.getByRole('button', {
    name: 'Reload word list',
    exact: true,
  });
  await expect(retry).toBeVisible();
  const fit = await retry.evaluate((element) => ({
    overflow: element.scrollWidth - element.clientWidth,
    width: element.getBoundingClientRect().width,
  }));
  expect(fit.overflow).toBeLessThanOrEqual(0);
  expect(fit.width).toBeGreaterThanOrEqual(44);
});

// regression: word-tiles-focus-ring-invisible-on-dark-squares
test('storybook integration: word-tiles keyboard focus ring stands out on dark and light squares', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await openStory(page, 'opening');
  for (const id of ['b1', 'a1']) {
    const cell = page.getByTestId(`game-session-board-cell-${id}`);
    await cell.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    const best = await cell.evaluate((element) => {
      const parse = (value: string) =>
        (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (rgb: number[]) => {
        const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
          const c = channel / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: number[], b: number[]) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
      };
      const css = getComputedStyle(element);
      const background = parse(css.backgroundColor);
      const ring = parse(css.outlineColor);
      const inner = parse(css.boxShadow);
      return {
        focused: element.matches(':focus-visible'),
        contrast: Math.max(
          contrast(ring, background),
          contrast(inner, background)
        ),
      };
    });
    expect(best.focused, `dark ${id} focus-visible`).toBe(true);
    expect(best.contrast, `dark ${id} ring contrast`).toBeGreaterThanOrEqual(3);
  }
});

// regression: word-tiles-board-drops-after-submit
test('storybook integration: word-tiles the board stays put within its workspace when a played word passes the turn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'two-player-match');
  const offset = async () =>
    page.evaluate(() => {
      const workspace = document.querySelector(
        '[data-component="WordTileWorkspace"]'
      );
      const board = document.querySelector(
        '[aria-label="Scrollable word board"]'
      );
      if (!workspace || !board) return null;
      return (
        board.getBoundingClientRect().top -
        workspace.getBoundingClientRect().top
      );
    });
  const before = await offset();
  await playWord(page, 'mouse');
  await expect(page.getByTestId('game-session-record')).toContainText('CAT');
  await expect(page.getByTestId('game-session-board-status')).toHaveText(
    'Plan your next word while you wait.'
  );
  expect(before).not.toBeNull();
  expect(await offset()).toBe(before);
});

// regression: word-tiles-status-line-wraps-moves-board
test('storybook integration: word-tiles phone status line stays one line while words are checked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const status = page.getByTestId('game-session-board-status');
  const height = async () =>
    status.evaluate((element) => element.getBoundingClientRect().height);
  await openStory(page, 'opening');
  const oneLine = await height();
  for (const [story, text] of [
    ['checking-words', 'checking words'],
    ['place-a-word', 'CAT 5 × 2 = 10 points'],
  ] as const) {
    await openStory(page, story);
    await expect(status).toContainText(text);
    expect(await height(), story).toBe(oneLine);
  }
});

// regression: word-tiles-desktop-own-seat-below-fold
test('storybook integration: word-tiles desktop keeps the own seat whole in an 844px-tall window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  for (const story of [
    'two-player-match',
    'place-a-word',
    'enlarged-coordinates',
    'word-list-unavailable',
    'game-over',
  ]) {
    await openStory(page, story);
    const seat = await page
      .getByTestId('game-session-seat-near')
      .first()
      .evaluate((element) => element.getBoundingClientRect().bottom);
    expect(seat, story).toBeLessThanOrEqual(844);
  }
});

// regression: word-tiles-bonus-squares-one-colour
test('storybook integration: word-tiles bonus squares are told apart by colour as well as text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 844 });

  await openStory(page, 'opening');
  const fills = await page.evaluate(() => {
    const board = document.querySelector('[data-testid="game-session-board"]');
    const fill = (square: string) => {
      const cell = board?.querySelector(
        `[data-state="empty"][data-square="${square}"]`
      );
      return cell ? getComputedStyle(cell).backgroundColor : null;
    };
    return ['DL', 'TL', 'DW', 'TW'].map(fill);
  });
  expect(fills.every((value) => value !== null)).toBe(true);
  expect(new Set(fills).size).toBe(4);
});

// regression: word-tiles-four-player-score-band
test('four named seats and scores share the 390px match band, two by two', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'four-player-match');
  const seats = page
    .getByRole('list', { name: 'Players' })
    .getByRole('listitem');
  await expect(seats).toHaveCount(4);
  const tops = await seats.evaluateAll((items) =>
    items.map((seat) => seat.getBoundingClientRect().top)
  );
  expect(tops[0]).toBe(tops[1]);
  expect(tops[2]).toBe(tops[3]);
  expect(tops[2]).toBeGreaterThan(tops[0] ?? 0);
  for (const name of ['avery', 'jordan_plays', 'morgan', 'robin_42']) {
    const seat = seats.filter({ hasText: name });
    await expect(seat).toContainText('Score 0');
    const identity = seat.locator('[title]').filter({ hasText: name }).last();
    expect(
      await identity.evaluate((node) => node.scrollWidth <= node.clientWidth)
    ).toBe(true);
  }
});

// regression: word-tiles-placement-match-commands
test('the placement footer shows draw and resignation directly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'place-a-word');
  await expect(page.getByTestId('game-session-board-submit')).toBeVisible();
  await expect(page.getByTestId('game-session-offer-draw')).toHaveCount(0);
  await expect(page.getByTestId('game-session-resign-now')).toHaveCount(0);
  await expect(page.getByTestId('game-session-commands')).toHaveCount(0);
  await expect(page.getByTestId('game-session-offer')).toBeVisible();
  await expect(page.getByTestId('game-session-resign')).toBeVisible();
});

// regression: word-tiles-desktop-view-controls-jump
test('desktop keeps one fitted board and its rack in place across keyboard navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStory(page, 'two-player-match');
  const board = page.getByTestId('game-session-board');
  const rack = page.getByTestId('game-session-board-rack');
  await expect(board).toHaveAttribute('data-enlarged', 'false');
  const before = await Promise.all([board.boundingBox(), rack.boundingBox()]);
  await page.getByTestId('game-session-board-cell-h8').press('Control+End');
  await expect(page.getByTestId('game-session-board-cell-o15')).toBeFocused();
  await expect(
    page.getByRole('button', { name: /^(Fit board|Enlarge board)$/ })
  ).toHaveCount(0);
  expect(await Promise.all([board.boundingBox(), rack.boundingBox()])).toEqual(
    before
  );
});

// regression: word-tiles-native-scrollbar-clips-squares
// regression: word-tiles-find-square-reads-as-text
test('phone navigation exposes full sized corner buttons clear of both scrollbars', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, 'two-player-match');
  const clip = page.getByRole('region', { name: 'Scrollable word board' });
  await expect(clip).toHaveAttribute('data-enlarged', 'true');
  await page.getByTestId('game-session-board-cell-h8').focus();
  for (const [key, id] of [
    ['Control+Home', 'a1'],
    ['End', 'o1'],
    ['Control+End', 'o15'],
    ['Home', 'a15'],
  ] as const) {
    await page.keyboard.press(key);
    const target = page.getByTestId('game-session-board-cell-' + id);
    await expect(target).toBeFocused();
    await expect(target).toHaveRole('button');
    await expect(target).toHaveAccessibleName(new RegExp(id));
    await expect
      .poll(() =>
        target.evaluate((cell) => {
          const viewport = cell.closest('[role="region"]');
          if (!viewport) return false;
          const rect = cell.getBoundingClientRect();
          const bounds = viewport.getBoundingClientRect();
          return (
            rect.width >= 44 &&
            rect.height >= 44 &&
            rect.left >= bounds.left &&
            rect.top >= bounds.top &&
            rect.right <= bounds.left + viewport.clientWidth + 0.5 &&
            rect.bottom <= bounds.top + viewport.clientHeight + 0.5
          );
        })
      )
      .toBe(true);
  }
});
