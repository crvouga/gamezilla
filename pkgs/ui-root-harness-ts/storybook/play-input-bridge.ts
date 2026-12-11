import type { BrowserContext, Page } from '@playwright/test';
import {
  isPlayInput,
  PLAY_INPUT_BINDING,
  type PlayInput,
} from './play-input-protocol';

async function perform(page: Page, input: PlayInput): Promise<void> {
  if (input.kind === 'click') {
    await page.mouse.click(input.x, input.y, { clickCount: input.times });
    return;
  }
  for (const { press, key } of input.keys) await page.keyboard[press](key);
}

export async function connectPlayInput(context: BrowserContext): Promise<void> {
  await context.exposeBinding(
    PLAY_INPUT_BINDING,
    async ({ page }, input: unknown) => {
      if (!isPlayInput(input))
        throw new Error('a story asked for input no browser can give');
      await perform(page, input);
    }
  );
}
