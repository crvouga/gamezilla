import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { waitUntil } from '@pkgs/ui-testing-root-shared-ts/wait';
import type { ContentJourneyDevice } from './content-journey-device';
import {
  contentTap,
  openContentPlace,
  openContentSection,
} from './content-journey-device';

const SETTLED_PUBLICATION = 'ublished';

async function dismissWithdrawal(device: ContentJourneyDevice): Promise<void> {
  const dialog = device.ui.get('content-withdraw-dialog');
  const dismiss = device.ui.get('content-withdraw-dismiss');
  const outcome = await waitUntil(
    async () => {
      if (!(await dialog.isVisible())) return 'closed';
      if (await dismiss.isVisible()) return 'dismiss';
      return undefined;
    },
    {
      now: wallClock.now,
      timers: wallTimers,
      timeoutMs: device.timeoutMs,
      description: 'withdrawal dialog to close or offer dismissal',
    }
  );
  if (outcome === 'closed') return;
  try {
    await dismiss.tap(device);
  } catch (error) {
    if (await dialog.isVisible()) throw error;
  }
  await dialog.wait('hidden', device);
}

export async function withdrawJourneyPublications(args: {
  device: ContentJourneyDevice;
  documentIds: readonly string[];
}): Promise<void> {
  for (const id of [...args.documentIds].reverse()) {
    await openContentSection(args.device, 'build');
    await contentTap(args.device, `content-draft-${id}`);
    await openContentPlace(args.device, 'publish');
    if (!(await args.device.ui.get('content-withdraw').isVisible())) continue;
    await args.device.ui
      .get('content-publication-status')
      .expect.text(SETTLED_PUBLICATION, { ...args.device, exact: false });
    await contentTap(args.device, 'content-withdraw');
    await contentTap(args.device, 'content-withdraw-confirm');
    await args.device.ui.get('content-withdraw').wait('hidden', args.device);
    await dismissWithdrawal(args.device);
  }
}
