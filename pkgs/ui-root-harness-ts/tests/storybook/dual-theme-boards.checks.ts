import { expect, type Page, test } from '@playwright/test';

type DualThemeStory = {
  readonly id: string;
  readonly selector: string;
  readonly token: string;
};

const DUAL_THEME_STORIES: readonly DualThemeStory[] = [
  {
    id: 'screens-settings-index--default',
    selector: '[data-component="ThemeProvider"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-pathgridboard--states',
    selector: '[data-game-surface="numberlink"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-chessboard--initial',
    selector: '[data-component="ChessBoard"]',
    token: '--chess-sq-light',
  },
  {
    id: 'product-discdropboard--winning',
    selector: '[data-game-surface="connect-four"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-cellgridboard--states',
    selector: '[data-game-surface="battleship"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-cardtable--states',
    selector: '[data-game-surface="hearts"]',
    token: '--ui-color-background',
  },
  {
    id: 'components-inputs-trailarena--states',
    selector: '[data-game-surface="light-cycles"]',
    token: '--ui-color-background',
  },
  {
    id: 'components-inputs-paddlecourt--states',
    selector: '[data-game-surface="pong"]',
    token: '--ui-color-background',
  },
  {
    id: 'organisms-games-gamequoridorboard--states',
    selector: '[data-game-surface="quoridor"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-tileboard--states',
    selector: '[data-game-surface="sokoban"]',
    token: '--ui-color-background',
  },
  {
    id: 'product-wordtileboard--states',
    selector: '[data-game-surface="word-tiles"]',
    token: '--ui-color-background',
  },
];

async function resolveStoryColor(
  page: Page,
  story: DualThemeStory,
  scheme: 'dark' | 'light'
): Promise<string> {
  const errors: string[] = [];
  const onError = (error: Error) => errors.push(error.message);
  page.on('pageerror', onError);
  try {
    await page.goto(`/iframe.html?id=${story.id}&globals=theme:${scheme}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    const target = page.locator(story.selector).first();
    await expect(target).toBeVisible();
    const resolved = await target.evaluate((element, cssVar) => {
      const doc = element.ownerDocument;
      const probe = doc.createElement('span');
      probe.style.color = getComputedStyle(element).getPropertyValue(cssVar);
      doc.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, story.token);
    expect(errors, `${story.id} (${scheme})`).toEqual([]);
    expect(resolved, `${story.id} (${scheme})`).toMatch(/^rgba?\(/);
    return resolved;
  } finally {
    page.off('pageerror', onError);
  }
}

test('storybook integration: settings and all ten game boards adapt to dark and light themes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  for (const story of DUAL_THEME_STORIES) {
    const darkColor = await resolveStoryColor(page, story, 'dark');
    const lightColor = await resolveStoryColor(page, story, 'light');
    expect(lightColor, story.id).not.toBe(darkColor);
  }
});

type ButtonFaceToken = readonly [face: string, token: string];

const BUTTON_FACE_TOKENS: readonly ButtonFaceToken[] = [
  ['primary', '--ui-color-on-primary'],
  ['reward', '--ui-color-on-amber'],
  ['danger', '--ui-color-on-destructive'],
  ['feedback-success', '--ui-color-on-success'],
  ['primary-outline', '--ui-color-tint'],
  ['danger-outline', '--ui-color-destructive'],
  ['primary-ghost', '--ui-color-tint'],
  ['disabled', '--ui-color-text-secondary'],
  ['locked', '--ui-color-text-secondary'],
];

async function checkButtonFaceColors(
  page: Page,
  scheme: 'dark' | 'light'
): Promise<void> {
  await page.goto(
    `/iframe.html?id=components-inputs-button--states&globals=theme:${scheme}`
  );
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-app-shell', '');
  });
  for (const [face, token] of BUTTON_FACE_TOKENS) {
    const button = page.locator(`button.btn[data-face="${face}"]`).first();
    await expect(button, `${scheme} ${face}`).toBeVisible();
    const { labelColor, expectedColor } = await button.evaluate(
      (element, cssVar) => {
        const doc = element.ownerDocument;
        const label = element.querySelector('p');
        const probe = doc.createElement('span');
        probe.style.color = getComputedStyle(element).getPropertyValue(cssVar);
        doc.body.append(probe);
        const expected = getComputedStyle(probe).color;
        probe.remove();
        return {
          labelColor: label ? getComputedStyle(label).color : '',
          expectedColor: expected,
        };
      },
      token
    );
    expect(labelColor, `${scheme} ${face} (${token})`).toBe(expectedColor);
  }
}

test('storybook integration: button label colors follow theme tokens inside data-app-shell', async ({
  page,
}) => {
  await checkButtonFaceColors(page, 'light');
  await checkButtonFaceColors(page, 'dark');
});
