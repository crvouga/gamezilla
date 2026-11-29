import {
  type ContentJourneyDevice,
  contentTap,
  openContentSection,
} from './content-journey-device';

/**
 * Discover the edition through Play puzzles and its pagination: a pack
 * opens its grid, a puzzle on its own its board.
 */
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
