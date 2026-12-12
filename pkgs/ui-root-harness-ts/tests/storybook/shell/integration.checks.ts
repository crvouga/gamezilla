// @io-wall-ok timers
import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

// regression: space-management-stories-document-examples
test('storybook integration: space management stories document the production components', async ({
  request,
}) => {
  const response = await request.get('/manifests/components.json');
  await expect(response).toBeOK();
  const manifest: unknown = await response.json();
  for (const [id, name, file] of [
    [
      'screens-spaces-members',
      'SpaceMemberRosterView',
      'space-member-roster-view',
    ],
    ['screens-spaces-share', 'SpaceSharingPanel', 'space-sharing-panel'],
    [
      'screens-spaces-remove-person',
      'SpaceManagementView',
      'space-management-view',
    ],
  ] as const) {
    expect(manifest).toMatchObject({
      components: {
        [id]: {
          reactComponentMeta: {
            exportName: name,
            filePath: expect.stringContaining(
              `/libs/spaces-client-ts/src/${file}.tsx`
            ),
          },
        },
      },
    });
  }
});

async function open(
  page: Page,
  id: string,
  width: number,
  viewpoint: 'host' | 'guest' = 'host'
): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(
    `/iframe.html?id=${id}&viewMode=story&globals=theme:light${viewpoint === 'guest' ? ';spaceViewpoint:guest' : ''}`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
}

function delayFramesWhileStarting(): void {
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    document.querySelector('[data-starting-style]') === null
      ? frame(callback)
      : frame(() => {
          window.setTimeout(() => frame(callback), 300);
        });
}

// regression: crash-details-asserted-before-fade-in
test('storybook integration: the crash screen details are shown once their fade-in starts on a slow frame', async ({
  page,
}) => {
  await page.addInitScript(delayFramesWhileStarting);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/iframe.html?id=screens-shell-crash--long-message-details&viewMode=story&globals=theme:dark'
  );
  await expect
    .poll(() =>
      page
        .locator('#storybook-root')
        .evaluate((root) =>
          root.getAttribute('data-story-status') === 'error'
            ? `error: ${root.getAttribute('data-story-error')}`
            : root.getAttribute('data-story-ready')
        )
    )
    .toBe('true');
  await expect(
    page.getByRole('region', { name: 'Error message' })
  ).toBeVisible();
});

// regression: storybook-screen-missing-product-navigation
test('storybook integration: the compact lobby keeps the production bottom tabs', async ({
  page,
}) => {
  await open(page, 'screens-spaces-home--populated', 390);
  await expect(
    page.getByRole('navigation', { name: 'Navigation' })
  ).toBeVisible();
  await expect(page.getByTestId('tab-spaces')).toBeVisible();
  await expect(page.getByTestId('tab-profile')).toBeVisible();
  await expect(page.locator('[data-component="AppBar"]')).toHaveCount(0);
});

// regression: storybook-sidebar-story-misses-initial-mount
test('storybook integration: screens-shell-app-bar--spaces-current renders the signed-in account in the desktop app bar', async ({
  page,
}) => {
  await open(page, 'screens-shell-app-bar--spaces-current', 1440);
  const bar = page.locator('[data-component="AppBar"]');
  await expect(
    bar.getByRole('button', { name: 'Account menu', exact: true })
  ).toBeVisible();
});

test('storybook integration: screens-spaces-home--populated keeps the production desktop app bar', async ({
  page,
}) => {
  await open(page, 'screens-spaces-home--populated', 1440);
  const bar = page.locator('[data-component="AppBar"]');
  await expect(bar).toBeVisible();
  await expect(bar.getByTestId('tab-spaces')).toBeVisible();
  await expect(
    bar.getByRole('button', { name: 'Account menu', exact: true })
  ).toBeVisible();
  await expect(page.locator('[data-component="AppTabBar"]')).toHaveCount(0);
});

test('storybook integration: an open space on desktop shows its own bar in place of the app bar', async ({
  page,
}) => {
  await open(page, 'screens-space-home--host-choosing', 1440);
  await expect(page.locator('[data-component="SpaceBar"]')).toHaveCount(1);
  await expect(page.locator('[data-component="AppBar"]')).toHaveCount(0);
  await expect(page.locator('[data-component="AppTabBar"]')).toHaveCount(0);
});

// regression: storybook-space-home-two-space-headers
test('storybook integration: screens-space-home--host-choosing has exactly one real compact space header', async ({
  page,
}) => {
  await open(page, 'screens-space-home--host-choosing', 390);
  await expect(page.getByTestId('space-title')).toHaveCount(1);
  await expect(page.getByTestId('space-title')).toHaveText('Friday game night');
  const bar = page.locator('[data-space-row="actions"]');
  await expect(bar).toHaveCount(1);
  await expect(
    bar.getByRole('button', { name: 'Account menu', exact: true })
  ).toHaveCount(0);
  await expect(bar.getByTestId('space-name')).toHaveText('Friday game night');
  await expect(page.locator('[data-component="AppTabBar"]')).toHaveCount(0);
});

test('storybook integration: a stack route keeps its header without bottom tabs', async ({
  page,
}) => {
  await open(page, 'screens-settings-index--default', 390);
  await expect(
    page.getByRole('switch', { name: 'Sound effects' })
  ).toBeVisible();
  await expect(page.locator('[data-component="AppTabBar"]')).toHaveCount(0);
});

// regression: space-menu-tooltip-obscures-choosing-heading
// regression: space-bar-minimize-tooltip-over-stage
test('storybook integration: a focused Minimize button keeps the choosing heading clear on a phone', async ({
  page,
}) => {
  await open(page, 'space-choosing--screen', 390, 'guest');
  await page.keyboard.press('Tab');
  const minimize = page.getByRole('button', { name: 'Minimize space' });
  await minimize.focus();
  await expect(minimize).toBeFocused();
  const tip = page.getByRole('tooltip').filter({ hasText: 'Minimize space' });
  await expect(tip).toBeVisible();
  const bubble = await tip.boundingBox();
  const heading = await page
    .getByRole('heading', { name: /is choosing a game/i })
    .boundingBox();
  if (!bubble || !heading) throw new Error('Missing tooltip or heading');
  expect(bubble.y + bubble.height).toBeLessThanOrEqual(heading.y);
});

const hostActions = [
  'Space settings',
  'People in this space',
  'Space activity',
  'Minimize space',
  'Stop space',
];
const guestActions = [
  'Space settings',
  'People in this space',
  'Space activity',
  'Minimize space',
  'Leave space',
];

async function expectSpaceActions(
  page: Page,
  width: number,
  story: string,
  names: readonly string[]
): Promise<void> {
  await open(page, `screens-space-home--${story}`, width);
  const bar = page.locator('[data-space-row="actions"]');
  const buttons = bar.locator('[data-space-row="tools"] button');
  await expect(buttons).toHaveCount(names.length);
  const back = await bar.getByRole('button').first().boundingBox();
  if (!back) throw new Error('Missing Back button');
  let previousRight = back.x + back.width;
  for (const [index, name] of names.entries()) {
    const button = buttons.nth(index);
    await expect(button).toHaveAccessibleName(name);
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = await button.boundingBox();
    if (!box) throw new Error(`Missing button: ${name}`);
    const target = width >= 1024 ? 36 : 44;
    expect(box.width).toBeGreaterThanOrEqual(target);
    expect(box.height).toBeGreaterThanOrEqual(target);
    expect(
      Math.abs(box.y + box.height / 2 - (back.y + back.height / 2))
    ).toBeLessThan(2);
    expect(box.x).toBeGreaterThanOrEqual(previousRight);
    previousRight = box.x + box.width;
  }
  await expect(bar.getByTestId('space-title')).toHaveCount(1);
}

// regression: space-toolbar-wraps-on-phone
test('storybook integration: every host space action fits at 320px with a long title', async ({
  page,
}) => {
  await expectSpaceActions(page, 320, 'long-name', hostActions);
});

for (const width of [390, 1440]) {
  test(`storybook integration: every host space action fits at ${width}px with a long title`, async ({
    page,
  }) => {
    await expectSpaceActions(page, width, 'long-name', hostActions);
  });
}

for (const width of [320, 390, 1440]) {
  test(`storybook integration: every guest space action fits at ${width}px`, async ({
    page,
  }) => {
    await expectSpaceActions(page, width, 'guest-waiting', guestActions);
  });
}
