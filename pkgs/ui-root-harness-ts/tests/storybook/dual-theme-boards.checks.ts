import type { Page } from '@playwright/test';
import { expect, test } from '../../storybook/browser-test';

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

test('storybook integration: settings adapt to dark and light themes while all ten game boards keep unified compatible palettes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  for (const story of DUAL_THEME_STORIES) {
    const darkColor = await resolveStoryColor(page, story, 'dark');
    const lightColor = await resolveStoryColor(page, story, 'light');
    if (story.id === 'screens-settings-index--default') {
      expect(lightColor, story.id).not.toBe(darkColor);
    } else {
      expect(lightColor, story.id).toBe(darkColor);
    }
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

const PLAIN_STOP_SQUARE_PATH =
  'M15.5 4c.28 0 .5.22.5.5v11a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5zm-11-1C3.67 3 3 3.67 3 4.5v11c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-11c0-.83-.67-1.5-1.5-1.5z';

function measureConnectFourMobileFit() {
  const region = document.querySelector<HTMLElement>('[data-game-board]');
  const board = document.querySelector<HTMLElement>(
    '[data-testid="game-session-board"]'
  );
  const prompt = document.querySelector<HTMLElement>(
    '[data-testid="game-session-board-prompt"]'
  );
  const controls = document.querySelector<HTMLElement>(
    '[data-game-slot="controls"]'
  );
  if (!region || !board || !prompt || !controls) return null;
  return {
    regionScrollHeight: region.scrollHeight,
    regionClientHeight: region.clientHeight,
    boardBottom: board.getBoundingClientRect().bottom,
    regionBottom: region.getBoundingClientRect().bottom,
    promptBottom: prompt.getBoundingClientRect().bottom,
    controlsTop: controls.getBoundingClientRect().top,
    resignPath:
      document
        .querySelector('[data-testid="game-session-resign-now"] svg path')
        ?.getAttribute('d') ?? '',
    endPath:
      document
        .querySelector('[aria-label="Stop space"] svg path')
        ?.getAttribute('d') ?? '',
  };
}

test('storybook integration: connect-four 414x714 light mode fits without cutoff and avoids square icons', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 414, height: 714 });
  await page.goto(
    '/iframe.html?id=screens-games-connect-four-board--your-turn&viewMode=story&globals=theme:light;motion:reduced'
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  await info.attach('connect-four-414x714-light', {
    body: await page.screenshot({
      path: info.outputPath('connect-four-414x714-light.png'),
    }),
    contentType: 'image/png',
  });
  const fit = await page.evaluate(measureConnectFourMobileFit);
  expect(fit).not.toBeNull();
  if (!fit) return;
  expect(fit.regionScrollHeight).toBeLessThanOrEqual(
    fit.regionClientHeight + 1
  );
  expect(fit.boardBottom).toBeLessThanOrEqual(fit.regionBottom + 1);
  expect(fit.promptBottom).toBeLessThanOrEqual(fit.controlsTop + 1);
  expect(fit.resignPath).not.toBe('');
  expect(fit.resignPath).not.toBe(PLAIN_STOP_SQUARE_PATH);
  expect(fit.endPath).not.toBe('');
  expect(fit.endPath).not.toBe(PLAIN_STOP_SQUARE_PATH);
  expect(fit.resignPath).not.toBe(fit.endPath);
});
