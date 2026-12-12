import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

// regression: account-connect-error-label-clipped
test('storybook integration: Apple connection retry fits at 390 pixels', async ({
  page,
}) => {
  await assertAccountRetry(page, 390);
});

// regression: friend-long-name-escapes-profile
test('storybook integration: the long username leaves the profile menu reachable at 390 pixels', async ({
  page,
}) => {
  await open(page, 'screens-friends-user--long-name', 390);
  await expect(page.getByTestId('friend-user-username')).toHaveText(
    `@${'w'.repeat(32)}`
  );
  const title = page.getByRole('heading', { level: 1 });
  const menu = page.locator('header [aria-haspopup="menu"]').first();
  await expect(title).toBeVisible();
  await expect(menu).toBeVisible();
  const titleBox = await title.boundingBox();
  const menuBox = await menu.boundingBox();
  if (!titleBox || !menuBox)
    throw new Error('Profile header controls are missing');
  expect(titleBox.x).toBeGreaterThanOrEqual(0);
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(menuBox.x);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(390);
});

// regression: synthetic-population-initial-state-fixture-saveable
test('storybook integration: failed initial population configuration cannot be saved', async ({
  page,
}) => {
  await open(page, 'screens-admin-synthetic-population-config--failed', 390);
  await expectNothingToSave(page, 'failed');
});

async function expectNothingToSave(page: Page, state: 'loading' | 'failed') {
  await expect(
    page.getByText(
      state === 'loading'
        ? 'Reading population settings…'
        : 'Population settings could not be loaded.',
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    page.getByTestId('synthetic-population-desired-input')
  ).toHaveCount(0);
  await expect(page.getByTestId('synthetic-population-save')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Save synthetic population', exact: true })
  ).toHaveCount(0);
}

async function open(page: Page, story: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/iframe.html?id=${story}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

async function textBounds(label: Locator) {
  return label.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    const clippedBy: string[] = [];
    let parent = element.parentElement;
    for (let depth = 0; parent && depth < 10000; depth++) {
      const style = getComputedStyle(parent);
      if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) {
        const box = parent.getBoundingClientRect();
        if (text.left < box.left || text.right > box.right)
          clippedBy.push(parent.tagName);
      }
      parent = parent.parentElement;
    }
    return clippedBy;
  });
}

for (const width of [390, 768, 1440]) {
  // regression: account-connect-error-label-clipped
  test(`storybook integration: feedback remains readable in screens-matchmaking-home--find-fails at ${width}/dark`, async ({
    page,
  }) => {
    await open(page, 'screens-matchmaking-home--find-fails', width);
    const retry = await expectReadableRetryToast(page, "Couldn't do that");
    await expect(retry).toBeEnabled();
  });

  // regression: account-connect-error-label-clipped
  test(`storybook integration: feedback remains readable in screens-billing--checkout-provider-unavailable at ${width}/dark`, async ({
    page,
  }) => {
    await open(page, 'screens-billing--checkout-provider-unavailable', width);
    const retry = await expectReadableRetryToast(
      page,
      "Couldn't open checkout. Nothing was charged."
    );
    await expect(retry).toBeEnabled();
  });

  // regression: account-connect-error-label-clipped
  test(`storybook integration: account retry label stays readable at ${width}/dark`, async ({
    page,
  }) => {
    await assertAccountRetry(page, width);
  });

  // regression: friend-long-name-escapes-profile
  test(`storybook integration: a long friend name stays inside its profile at ${width}/dark`, async ({
    page,
  }) => {
    await assertFriendName(page, width);
  });
}

// regression: account-connect-error-label-clipped
for (const sample of [
  {
    feedback: 'loading',
    story: 'components-inputs-button--loading',
    owner: 'button.btn',
    label: 'Saving…',
  },
  {
    feedback: 'success',
    story: 'patterns-asynchronous-save--saved',
    owner: '[data-testid="toast"]',
    label: 'Saved',
  },
  {
    feedback: 'retry',
    story: 'patterns-asynchronous-save--failed',
    owner: '[data-testid="toast-retry"]',
    label: 'Try again',
  },
])
  test(`storybook integration: ${sample.feedback} feedback fits beyond the shorter idle label`, async ({
    page,
  }) => {
    await open(page, sample.story, 390);
    const owner = page.locator(sample.owner);
    await expect(owner).toHaveCount(1);
    const label = owner
      .locator('p:not([aria-hidden="true"] p)')
      .filter({ hasText: sample.label });
    await expect(label).toBeVisible();
    expect(await textBounds(label)).toEqual([]);
    const box = await owner.boundingBox();
    expect(box).not.toBeNull();
    if (box === null) throw new Error('Feedback surface is missing');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });

// regression: friend-long-name-escapes-profile
for (const width of [390, 768, 1440])
  test(`storybook integration: one-line inline text keeps a constrained box at ${width}`, async ({
    page,
  }) => {
    await open(page, 'primitives-text--single-line', width);
    for (const id of [
      'clamped-text',
      'clamped-inherited-text',
      'clamped-strong',
    ]) {
      const text = page.getByTestId(id);
      await expect(text).toHaveText(
        'a_really_long_username_that_keeps_going_and_going'.repeat(8)
      );
      const geometry = await text.evaluate((element) => {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const parent = element.parentElement?.getBoundingClientRect();
        return {
          clipped: element.scrollWidth > element.clientWidth,
          overflow: style.overflowX,
          ellipsis: style.textOverflow,
          oneLine: box.height <= Number.parseFloat(style.lineHeight) + 1,
          contained:
            parent !== undefined &&
            box.left >= parent.left &&
            box.right <= parent.right,
        };
      });
      expect(geometry).toEqual({
        clipped: true,
        overflow: 'hidden',
        ellipsis: 'ellipsis',
        oneLine: true,
        contained: true,
      });
    }
    await expect(page.getByTestId('unclamped-inline-text')).toHaveCSS(
      'display',
      'inline'
    );
  });

// regression: synthetic-population-initial-state-fixture-saveable
for (const state of ['loading', 'failed'] as const)
  test(`storybook integration: initial ${state} cannot save unknown configuration`, async ({
    page,
  }) => {
    await open(
      page,
      `screens-admin-synthetic-population-config--${state}`,
      390
    );
    await expectNothingToSave(page, state);
  });

// regression: connect-four-finished-fixture-missing-record
for (const state of ['won', 'lost', 'full-board-draw'])
  test(`storybook integration: ${state} board retains its move record`, async ({
    page,
  }) => {
    await open(page, `screens-games-connect-four-board--${state}`, 390);
    await expect(page.getByText('No moves yet.', { exact: true })).toHaveCount(
      0
    );
    await expectFinishedRecord(page);
  });

// regression: connect-four-finished-fixture-missing-record
test('storybook integration: literal won Connect Four retains its move record', async ({
  page,
}) => {
  await open(page, 'screens-games-connect-four-board--won', 390);
  await expect(page.getByText('No moves yet.', { exact: true })).toHaveCount(0);
  await expectFinishedRecord(page);
});

async function expectFinishedRecord(page: Page) {
  const moves = page
    .getByTestId('game-session-record')
    .getByRole('list', { name: 'Moves played' })
    .getByRole('button', { includeHidden: true });
  await expect(moves.last()).toBeVisible();
  const earlier = page.getByTestId('game-session-earlier-moves');
  const left =
    (await earlier.count()) === 0
      ? 0
      : Number.parseInt((await earlier.textContent()) ?? '', 10);
  await expect(moves.first()).toHaveAttribute(
    'data-testid',
    `game-session-review-move-${left + 1}`
  );
  await moves.first().scrollIntoViewIfNeeded();
  await expect(moves.first()).toBeVisible();
}

async function assertAccountRetry(page: Page, width: number) {
  await open(page, 'screens-account--connect-failed', width);
  await expectReadableRetryToast(page, "Couldn't reach Apple");
  const connect = page.getByTestId('account-link-provider-apple');
  await expect(connect).toBeVisible();
  await expect(connect).toHaveAccessibleName('Connect');
  expect(
    await textBounds(connect.locator('p:not([aria-hidden="true"] p)'))
  ).toEqual([]);
}

async function expectReadableRetryToast(page: Page, message: string) {
  const toast = page.getByRole('alert').filter({ hasText: message });
  await expect(toast).toHaveCount(1);
  const text = toast.locator('p').filter({ hasText: message });
  await expect(text).toBeVisible();
  expect(await textBounds(text)).toEqual([]);
  const retry = toast.getByRole('button', { name: 'Try again', exact: true });
  await expect(retry).toBeVisible();
  expect(
    await textBounds(retry.locator('p:not([aria-hidden="true"] p)'))
  ).toEqual([]);
  return retry;
}

// regression: account-connect-error-label-clipped
test('storybook integration: literal account retry label stays readable on a phone', async ({
  page,
}) => {
  await assertAccountRetry(page, 390);
});

async function assertFriendName(page: Page, width: number) {
  await open(page, 'screens-friends-user--long-name', width);
  const name = page.getByTestId('friend-user-username');
  await expect(name).toHaveText('@wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww');
  const headings = page.getByRole('heading');
  const failures = await headings.evaluateAll((elements) =>
    elements.flatMap((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const fits = rect.left >= 0 && rect.right <= innerWidth;
      const overflowIsReadable =
        element.scrollWidth <= element.clientWidth ||
        (style.overflowX === 'hidden' && style.textOverflow === 'ellipsis');
      return fits && overflowIsReadable ? [] : [element.textContent];
    })
  );
  expect(failures).toEqual([]);
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  const menu = await page
    .locator('header [aria-haspopup="menu"]')
    .first()
    .boundingBox();
  expect(title).not.toBeNull();
  expect(menu).not.toBeNull();
  if (title === null || menu === null)
    throw new Error('Profile header controls are missing');
  const headerGeometry = await page
    .locator('header')
    .first()
    .evaluate((header) =>
      Array.from(
        header.querySelectorAll(
          '[data-component="ActionBar"], [data-component="ActionBar"] > div, h1, button'
        )
      ).map((element) => {
        const rect = element.getBoundingClientRect();
        const css = getComputedStyle(element);
        return {
          name: element.getAttribute('aria-label') ?? element.textContent,
          component: element.getAttribute('data-component'),
          left: rect.left,
          right: rect.right,
          width: rect.width,
          minWidth: css.minWidth,
          shrink: css.flexShrink,
        };
      })
    );
  expect(
    title.x + title.width,
    JSON.stringify(headerGeometry)
  ).toBeLessThanOrEqual(menu.x);
}

// regression: friend-long-name-escapes-profile
test('storybook integration: literal a long friend name stays inside its profile on a phone', async ({
  page,
}) => {
  await assertFriendName(page, 390);
});

// regression: synthetic-population-initial-state-fixture-saveable
test('storybook integration: literal initial loading cannot save unknown configuration', async ({
  page,
}) => {
  await open(page, 'screens-admin-synthetic-population-config--loading', 390);
  await expectNothingToSave(page, 'loading');
});

// regression: friend-profile-unavailable-recovery-missing
test('storybook integration: a deleted profile has a readable heading and direct Friends recovery', async ({
  page,
}) => {
  await open(page, 'screens-friends-user--deleted', 390);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Account deleted' })
  ).toBeVisible();
  await expect(page.getByText(/morgan|5a1e0000/i)).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Return to Friends' })
  ).toHaveAttribute('href', '/profile/friends');
  await expect(page.getByRole('button', { name: 'Add friend' })).toHaveCount(0);
});
