import type { Page } from '@playwright/test';

type StorybookChannel = {
  emit: (event: string, payload: unknown) => void;
};

export async function setCurrentStory(
  page: Page,
  storyId: string
): Promise<void> {
  await page.evaluate((id) => {
    function isStorybookChannel(value: unknown): value is StorybookChannel {
      return (
        typeof value === 'object' &&
        value !== null &&
        'emit' in value &&
        typeof value.emit === 'function'
      );
    }
    document
      .querySelector('#storybook-root')
      ?.removeAttribute('data-story-ready');
    const channel =
      '__STORYBOOK_ADDONS_CHANNEL__' in window
        ? window.__STORYBOOK_ADDONS_CHANNEL__
        : undefined;
    if (!isStorybookChannel(channel))
      throw new Error('Missing the Storybook channel');
    channel.emit('setCurrentStory', { storyId: id, viewMode: 'story' });
  }, storyId);
}
