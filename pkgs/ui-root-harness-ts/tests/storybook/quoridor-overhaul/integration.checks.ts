import { expect, test } from '../../../storybook/browser-test';
import {
  observeQuoridorInput,
  recordQuoridorState,
  warmQuoridorStory,
} from './evidence';
import { exerciseQuoridorNativeInput } from './native-input';

test.use({
  video: 'retain-on-failure',
  trace: 'retain-on-failure',
  hasTouch: true,
});

const journeys = {
  classic: [
    'opening',
    'keyboard-wall-cancellation',
    'place-a-wall',
    'refuse-a-crossing-wall',
    'keep-a-path-open',
    'pawn-identity-and-keyboard',
    'precise-coordinates',
    'rotate-wall-preview',
    'reach-opposite-edge',
    'watching',
    'no-walls-left',
    'won',
    'lost',
  ],
  hill: [
    'opening',
    'keyboard-wall-cancellation',
    'four-player-round',
    'recover-wall-placement',
    'precise-coordinates',
    'precise-wall-preview',
    'pass-and-continue',
    'reach-the-hill',
    'waiting-for-others',
    'won',
    'lost',
  ],
} as const;

const repeats = (width: number) => (width === 390 ? [1, 2, 3] : [1]);

for (const variant of ['classic', 'hill'] as const)
  for (const width of [390, 768, 1440])
    for (const repeat of repeats(width))
      test(`storybook integration: quoridor overhaul ${variant} ${width} dark${repeat > 1 ? ` repeat ${repeat}` : ''}`, async ({
        page,
      }, info) => {
        test.setTimeout(180_000);
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 1024,
        });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/*', (route) =>
          new URL(route.request().url()).hostname === '127.0.0.1'
            ? route.continue()
            : route.abort()
        );
        await observeQuoridorInput(page);
        await warmQuoridorStory(
          page,
          `screens-games-quoridor-${variant}--opening`
        );
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', {
          rate: width === 390 ? 4 : 1,
        });
        for (const journey of journeys[variant])
          await test.step(`${variant}: ${journey}`, async () => {
            await recordQuoridorState(
              page,
              info,
              `screens-games-quoridor-${variant}--${journey}`
            );
            if (journey === 'opening')
              await exerciseQuoridorNativeInput(page, info);
          });
        expect(errors).toEqual([]);
      });
