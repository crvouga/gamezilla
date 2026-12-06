import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { waitUntil } from '@pkgs/ui-testing-root-shared-ts/wait';
import {
  type ContentJourneyDevice,
  openContentSection,
} from './content-journey-device';

const SCROLL_TO_LIST_END = 1_000_000;

export async function discoverJourneyContent(
  device: ContentJourneyDevice,
  revisionId: string
): Promise<void> {
  const target = device.ui.get(`content-published-${revisionId}`);
  const more = device.ui.get('content-more-published');
  const library = device.ui.get('content-library');
  await openContentSection(device, 'play');
  await waitUntil(
    async () => {
      if (await target.isVisible()) return true;
      if (await more.isVisible()) {
        await library.scroll('down', SCROLL_TO_LIST_END);
      }
      return false;
    },
    {
      now: wallClock.now,
      timers: wallTimers,
      timeoutMs: device.timeoutMs,
      description: `published edition ${revisionId}`,
    }
  );
  await target.tap(device);
}
