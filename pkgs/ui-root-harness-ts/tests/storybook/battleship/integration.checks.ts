import { expect, test } from '@playwright/test';
import { verifyStoryScenario } from '../verify-story-scenario';
import { captureBattleEvidence, openBattleStory } from './evidence';
import { measureTargeting } from './responsiveness';

test.use({ video: 'on', trace: 'on', hasTouch: true });

const screens = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const stories = [
  'setup--empty',
  'setup--arrange-full-fleet',
  'setup--enlarged-placement',
  'setup--refused-off-board',
  'setup--locked',
  'board--opening',
  'board--correct-target-before-firing',
  'board--fire-a-shot',
  'board--hit-a-ship',
  'board--sink-a-ship',
  'board--sink-the-fleet',
  'board--sunk-by-rival',
  'board--waiting-for-opponent',
  'board--watching',
  'board--lost',
];

for (const viewport of screens)
  for (const story of stories)
    test(`storybook integration: battleship ${story} ${viewport.width}/dark`, async ({
      page,
    }, info) => {
      // The opening case also runs six timed sequences at 6x CPU.
      if (story === 'board--opening') test.slow();
      await page.setViewportSize(viewport);
      const errors = await openBattleStory(
        page,
        `screens-games-battleship-${story}`,
        info
      );
      if (story === 'board--fire-a-shot') {
        const impact = page
          .getByTestId('game-session-board-target-e5')
          .locator('span')
          .first();
        await expect(impact).toHaveAttribute('aria-hidden', 'true');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(impact).toHaveCSS('animation-name', /settle/);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(impact).toHaveCSS('animation-name', 'none');
      }
      await captureBattleEvidence(page, info);
      if (story === 'board--opening') await measureTargeting(page, info);
      expect(errors).toEqual([]);
      await info.attach('task-evidence-limits', {
        body: JSON.stringify({
          story,
          viewport,
          result: 'Storybook production component and native play completed',
          limits:
            'Component fixture evidence. Does not establish live multiplayer transport, persisted setup, or recovery in the running app. Native play may use synthesized touch; hasTouch alone is not physical touch evidence.',
        }),
        contentType: 'application/json',
      });
    });

// Capture the same fixture and viewports as the shared before review.
for (const width of [390, 1280]) {
  for (const story of [
    'screens-games-battleship-setup--partial',
    'screens-games-battleship-board--your-turn',
    'games-shared-game-tile--motifs',
  ]) {
    test(`battleship material review ${story} ${width}`, async ({
      page,
    }, info) => {
      await verifyStoryScenario(page, story, {
        width,
        height: width === 390 ? 844 : 800,
        globals: {},
        suffix: '',
      });
      await page.screenshot({
        path: info.outputPath(`${story}--${width}-dark.png`),
        fullPage: story === 'games-shared-game-tile--motifs',
        animations: 'disabled',
      });
      if (story === 'games-shared-game-tile--motifs') {
        for (const size of ['md', 'hero']) {
          const icon = page.locator(
            `[data-motif="fleet"][data-size="${size}"]`
          );
          await expect(icon).toBeVisible();
          await icon.screenshot({
            path: info.outputPath(`fleet-${size}-${width}.png`),
          });
        }
      }
    });
  }
}
