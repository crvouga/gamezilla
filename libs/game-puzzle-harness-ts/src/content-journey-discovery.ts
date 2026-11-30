import {
  type ContentJourneyDevice,
  contentTap,
  openContentSection,
} from './content-journey-device';

export async function discoverJourneyContent(
  device: ContentJourneyDevice,
  revisionId: string
): Promise<void> {
  const target = device.ui.get(`content-published-${revisionId}`);
  const moreId = 'content-more-published';
  await openContentSection(device, 'play');
  for (;;) {
    await target.wait('visible', { ...device, visibleOr: [moreId] });
    if (await target.isVisible()) break;
    await contentTap(device, moreId);
  }
  await target.tap(device);
}
