import type { ContentJourneyDevice } from './content-journey-device';
import {
  contentTap,
  openContentPlace,
  openContentSection,
} from './content-journey-device';

const SETTLED_PUBLICATION = 'ublished';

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
    await contentTap(args.device, 'content-withdraw-dismiss');
  }
}
