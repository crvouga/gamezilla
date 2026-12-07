import { dismissDialogOutcome } from '@pkgs/ui-testing-root-shared-ts/dismiss-dialog-outcome';
import type { ContentJourneyDevice } from './content-journey-device';
import {
  contentTap,
  openContentPlace,
  openContentSection,
} from './content-journey-device';

export async function withdrawJourneyPublications(args: {
  device: ContentJourneyDevice;
  documentIds: readonly string[];
}): Promise<void> {
  for (const id of [...args.documentIds].reverse()) {
    await openContentSection(args.device, 'build');
    await contentTap(args.device, `content-draft-${id}`);
    await openContentPlace(args.device, 'publish');
    const withdraw = args.device.ui.get('content-withdraw');
    if (!(await withdraw.isVisible())) continue;
    await contentTap(args.device, 'content-withdraw');
    await contentTap(args.device, 'content-withdraw-confirm');
    await dismissDialogOutcome(
      args.device.ui,
      'content-withdraw-dialog',
      'content-withdraw-dismiss',
      args.device
    );
    await withdraw.expect.hidden(args.device);
  }
}
