import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';
import {
  type ContentJourneyDevice,
  openContentSection,
} from './content-journey-device';

const SCROLL_TO_END = 1_000_000;
const PAGE_CHECK_MS = 250;

export async function discoverJourneyContent(
  device: ContentJourneyDevice,
  revisionId: string
): Promise<void> {
  const target = device.ui.get(`content-published-${revisionId}`);
  const library = device.ui.get('content-library');
  const moreId = 'content-more-published';
  const more = device.ui.get(moreId);
  await openContentSection(device, 'play');
  await target.wait('visible', { ...device, visibleOr: [moreId] });
  const pageChecks = Math.ceil(device.timeoutMs / PAGE_CHECK_MS);
  for (let check = 0; check < pageChecks; check += 1) {
    if (await target.isVisible()) {
      await target.tap(device);
      return;
    }
    if (await more.isVisible()) await library.scroll('down', SCROLL_TO_END);
    try {
      await target.wait('visible', {
        timeoutMs: Math.min(PAGE_CHECK_MS, device.timeoutMs),
      });
    } catch (error) {
      if (!(error instanceof TimeoutError)) throw error;
    }
  }
  await target.tap(device);
}
