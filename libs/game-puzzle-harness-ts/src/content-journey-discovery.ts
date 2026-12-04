import {
  type ContentJourneyDevice,
  contentTap,
  openContentSection,
} from './content-journey-device';

const MAX_MORE_PAGES = 1000;

export async function discoverJourneyContent(
  device: ContentJourneyDevice,
  revisionId: string
): Promise<void> {
  const target = device.ui.get(`content-published-${revisionId}`);
  const moreId = 'content-more-published';
  await openContentSection(device, 'play');
  for (let page = 0; page < MAX_MORE_PAGES; page++) {
    await target.wait('visible', { ...device, visibleOr: [moreId] });
    if (await target.isVisible()) {
      await target.tap(device);
      return;
    }
    await contentTap(device, moreId);
  }
  throw new Error(`${revisionId} was not found after ${MAX_MORE_PAGES} pages`);
}
