// @io-wall-ok — compare the hosted images with the shared portrait source.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { verifyStoryScenario } from '../verify-story-scenario';

const robotSource = `data:image/webp;base64,${readFileSync(
  new URL(
    '../../../../ui-root-client-ts/assets/fluent-emoji/robot.webp',
    import.meta.url
  )
).toString('base64')}`;

const screens = [
  'space-person-menu--add-bot',
  'screens-game-home--shared-choices',
  'screens-game-sessions-setup--host-ready-to-start',
  'screens-game-sessions-setup--bot-table',
  'screens-game-sessions-home--play-bot',
  'screens-game-sessions-stage--against-bot',
  'screens-game-sessions-result--bot-opponent',
  'screens-history-replay--bot-opponent',
  'screens-puzzles-stage--hint',
  'screens-puzzles-result--solved',
];

for (const id of screens) {
  for (const width of [390, 1280]) {
    test(`mascot-review ${id} ${width}`, async ({ page }, info) => {
      try {
        await verifyStoryScenario(page, id, {
          width,
          height: width === 390 ? 844 : 800,
          suffix: '',
          globals: { spaceRole: 'host' },
        });
      } finally {
        await page.screenshot({ path: info.outputPath(`${id}--${width}.png`) });
      }
      const portrait = page
        .locator(`#storybook-root img[src="${robotSource}"]:visible`)
        .first();
      await expect(portrait).toBeVisible();
      if (id === 'screens-game-sessions-stage--against-bot') {
        const bars = page.getByTestId(/^game-session-(white|black)$/);
        for (const [index, bar] of (await bars.all()).entries()) {
          await bar.screenshot({
            path: info.outputPath(`seat-${index}--${width}.png`),
          });
        }
      }
      if (id === 'screens-puzzles-stage--hint') {
        await expect(portrait).toHaveAttribute('width', '32');
        await page
          .getByText('Coach', { exact: true })
          .locator('../..')
          .screenshot({ path: info.outputPath(`coach--${width}.png`) });
      }
    });
  }
}
