import type { Page } from '@playwright/test';
import type { Viewport } from './evidence-shots';

export type EvidenceVideo = {
  readonly name: string;
  readonly story: string;
  readonly viewport: Viewport;
  readonly play: (page: Page, env: { readonly base: string }) => Promise<void>;
};

const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

/** A caption burned into the recording, so a clip explains itself. */
async function caption(page: Page, text: string): Promise<void> {
  await page.evaluate((words) => {
    let note = document.getElementById('evidence-caption');
    if (!note) {
      note = document.createElement('div');
      note.id = 'evidence-caption';
      note.setAttribute(
        'style',
        'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:999px;background:#000c;color:#fff;font:600 14px system-ui;pointer-events:none'
      );
      document.body.append(note);
    }
    note.textContent = words;
  }, text);
}

async function open(page: Page, base: string, story: string): Promise<void> {
  await page.goto(`${base}/iframe.html?id=${story}&viewMode=story`);
  await page
    .locator('#storybook-root[data-story-ready="true"]')
    .waitFor({ timeout: 30_000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
}

/** Moves the pointer onto a control and presses it slowly enough to see. */
async function press(page: Page, name: string | RegExp): Promise<void> {
  const target = page.getByRole('button', { name }).first();
  const box = await target.boundingBox();
  if (!box) throw new Error(`No control: ${String(name)}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 12,
  });
  await pause(page, 450);
  await page.mouse.down();
  await pause(page, 260);
  await page.mouse.up();
  await pause(page, 500);
}

/** The primary and amber ramps of an alternative palette: tokens only. */
const RETHEME: Readonly<Record<string, string>> = {
  '--ui-color-primary': '#1FB57A',
  '--ui-color-primary-top': '#3DDBA4',
  '--ui-color-primary-face': '#22B07A',
  '--ui-color-primary-deep': '#137A55',
  '--ui-color-primary-lip': '#0B5A3E',
  '--ui-color-primary-glow': '#7FF0C6',
  '--ui-color-amber': '#FF7AB6',
  '--ui-color-amber-top': '#FF9CCB',
  '--ui-color-amber-bottom': '#F0559C',
  '--ui-color-amber-lip': '#B32D6C',
};

async function retheme(page: Page, on: boolean): Promise<void> {
  await page.evaluate(
    ([vars, apply]) => {
      for (const [name, value] of Object.entries(vars)) {
        if (apply) document.documentElement.style.setProperty(name, value);
        else document.documentElement.style.removeProperty(name);
      }
    },
    [RETHEME, on] as const
  );
}

/** The five clips the change is reviewed on. */
export const EVIDENCE_VIDEOS: readonly EvidenceVideo[] = [
  {
    name: '1-buttons-and-toggle',
    story: 'components-inputs-button--states',
    viewport: 'desktop',
    play: async (page, { base }) => {
      await caption(page, 'Keys rise on hover and press onto their lip');
      for (const name of ['Play now', 'Claim', 'Settings']) {
        await press(page, new RegExp(`^${name}`)).catch(() => undefined);
      }
      await open(page, base, 'components-inputs-switch--toggle');
      await caption(page, 'The switch knob travels on the spring');
      for (let index = 0; index < 3; index += 1) {
        await page.getByRole('switch').first().click();
        await pause(page, 900);
      }
    },
  },
  {
    name: '2-shell-minimize-and-reopen',
    story: 'screens-games-chess-board--your-turn',
    viewport: 'desktop',
    play: async (page) => {
      await caption(page, 'State B: the space bar replaces the app bar');
      await pause(page, 1500);
      await caption(page, 'Minimize: the space shrinks into its live pill');
      await press(page, 'Minimize space');
      await pause(page, 1800);
      await caption(page, 'State C: the app bar with the live pill');
      await pause(page, 1200);
      await caption(page, 'The pill grows back into the space');
      await press(page, 'Return to Chess, your turn');
      await pause(page, 1800);
    },
  },
  {
    name: '3-chess-moves',
    story: 'screens-games-chess-board--opening',
    viewport: 'desktop',
    play: async (page) => {
      await caption(page, 'Pick up: the piece lifts, legal squares show');
      await press(page, 'e2, White pawn');
      await caption(page, 'Settle: the piece lands, the last move stays lit');
      await press(page, /^e4, empty/);
      await pause(page, 900);
      await caption(page, 'An illegal move: the piece wobbles and stays');
      await press(page, 'g1, White knight');
      await press(page, /^g4, empty/);
      await pause(page, 900);
      await caption(page, 'A legal one settles with a bounce');
      await press(page, /^f3, empty/);
      await pause(page, 1200);
    },
  },
  {
    name: '4-mobile-tab-bar-and-pill',
    story: 'screens-games-chess-board--your-turn',
    viewport: 'mobile',
    play: async (page) => {
      await caption(page, 'Phone, state B: the taped space bar');
      await pause(page, 1400);
      await press(page, 'Minimize space');
      await caption(page, 'State C: pill docked above the paper tab bar');
      await pause(page, 1800);
      await press(page, 'Search');
      await pause(page, 600);
      await press(page, 'Return to Chess, your turn');
      await caption(page, 'The pill grows back into the space');
      await pause(page, 1600);
    },
  },
  {
    name: '5-one-token-retheme',
    story: 'screens-spaces-home--populated',
    viewport: 'desktop',
    play: async (page, { base }) => {
      await caption(page, 'Tokens as shipped');
      await pause(page, 1500);
      await retheme(page, true);
      await caption(
        page,
        'Only --ui-color-primary* and --ui-color-amber* changed'
      );
      await pause(page, 2200);
      await open(page, base, 'screens-games-chess-board--your-turn');
      await retheme(page, true);
      await caption(page, 'The same token edit, on a game');
      await pause(page, 2200);
      await retheme(page, false);
      await caption(page, 'Reverted');
      await pause(page, 1500);
    },
  },
];
