import {
  createJourneyDraft,
  editJourneyMetadata,
} from './content-journey-authoring';
import type {
  ContentJourneyBoard,
  ContentJourneyDevice,
  PublishedJourneyContent,
} from './content-journey-device';
import {
  contentAttribute,
  contentExpectText,
  contentTap,
  leaveContentStage,
  openContentPlace,
  showContentHome,
} from './content-journey-device';

export type JourneyPackDraft = {
  documentId: string;
  title: string;
  puzzleId: string;
  puzzleTitle: string;
  existing: PublishedJourneyContent;
};

/** Creating a challenge within the ordinary pack builder, without publishing it. */
export async function createJourneyPackWithPuzzle(args: {
  device: ContentJourneyDevice;
  title: string;
  puzzleTitle: string;
  existing: PublishedJourneyContent;
  board: ContentJourneyBoard;
  onCreated: (id: string) => void;
}): Promise<JourneyPackDraft> {
  const device = args.device;
  const documentId = await createJourneyDraft(device, 'pack', args.title);
  args.onCreated(documentId);
  await contentTap(device, `content-add-puzzle-${args.existing.revisionId}`);
  await contentTap(device, 'content-create-in-pack');
  await contentTap(device, 'content-open-pack-puzzle');
  const puzzleId = await contentAttribute(
    device,
    'content-author',
    'data-documentid'
  );
  args.onCreated(puzzleId);
  await editJourneyMetadata(device, 'puzzle', args.puzzleTitle);
  await openContentPlace(device, 'board');
  await args.board.edit(device);
  await device.ui
    .get('content-draft-save-status')
    .expect.text('Saved on this device.', { ...device, exact: false });
  // Back from the pack's puzzle returns to the pack it was made in.
  await leaveContentStage(device);
  if (
    (await contentAttribute(device, 'content-author', 'data-documentid')) !==
    documentId
  )
    throw new Error('Back from the pack puzzle did not return to its pack');
  await openContentPlace(device, 'board');
  await device.ui
    .get(`content-pack-item-${puzzleId}`)
    .get('content-pack-menu')
    .tap(device);
  const up = device.ui.get('content-pack-up');
  await up.wait('enabled', device);
  await up.tap(device);
  await contentTap(device, `content-preview-puzzle-${puzzleId}`);
  await args.board.preview(device);
  await showContentHome(device);
  return {
    documentId,
    title: args.title,
    puzzleId,
    puzzleTitle: args.puzzleTitle,
    existing: args.existing,
  };
}

/** The working pack reopened: itself, with its puzzles in the order chosen. */
export async function observeJourneyPackDraft(
  device: ContentJourneyDevice,
  draft: JourneyPackDraft
): Promise<void> {
  if (
    (await contentAttribute(device, 'content-author', 'data-documentid')) !==
    draft.documentId
  )
    throw new Error('The working pack did not reopen at its own identity');
  for (const [id, title] of [
    [draft.puzzleId, draft.puzzleTitle],
    [draft.existing.documentId, draft.existing.title],
  ] as const)
    await contentExpectText(device, `content-pack-item-${id}`, title);
  const order = (await device.ui.get('content-pack-order').text()) ?? '';
  if (order.indexOf(draft.puzzleTitle) >= order.indexOf(draft.existing.title))
    throw new Error('The working pack lost the order chosen before reopening');
  await showContentHome(device);
}
