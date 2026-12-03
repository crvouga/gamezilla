import {
  type ContentJourneyBoard,
  type ContentJourneyDevice,
  contentTap,
} from '@libs/game-puzzle-harness-ts/content-journey-device';

async function edit(device: ContentJourneyDevice): Promise<void> {
  await contentTap(device, 'sokoban-tool-wall');
  await contentTap(device, 'sokoban-square-B2');
  const label = await device.ui
    .get('sokoban-square-B2')
    .attribute('aria-label');
  if (!label?.includes('wall'))
    throw new Error('Painting B2 with the wall tool did not make it a wall');
  await device.ui.get('sokoban-ready').expect.visible(device);
}

async function preview(device: ContentJourneyDevice): Promise<void> {
  await device.ui.get('sokoban-preview').expect.visible(device);
  const label = await device.ui
    .get('sokoban-preview-tile-7')
    .attribute('aria-label');
  if (label !== 'B2: wall')
    throw new Error(`The preview did not keep the painted wall: ${label}`);
}

export async function pushSokobanJourneyRight(
  device: ContentJourneyDevice
): Promise<void> {
  await device.ui.get('sokoban-board').expect.visible(device);
  await device.ui.get('sokoban-board').key('arrowRight');
  await device.ui
    .get('content-position-save-status')
    .expect.text('Progress saved on this device.', { ...device, exact: false });
}

export async function observeSokobanJourneyCounts(
  device: ContentJourneyDevice,
  moves: number,
  pushes: number
): Promise<void> {
  await device.ui.get('sokoban-board').expect.visible(device);
  const counts = device.ui.get('sokoban-counts');
  const shown = {
    moves: await counts.attribute('data-moves'),
    pushes: await counts.attribute('data-pushes'),
  };
  if (shown.moves !== String(moves) || shown.pushes !== String(pushes))
    throw new Error(
      `Expected ${moves} moves and ${pushes} pushes, the puzzle kept ${shown.moves} and ${shown.pushes}`
    );
}

async function solve(device: ContentJourneyDevice): Promise<void> {
  await pushSokobanJourneyRight(device);
  await pushSokobanJourneyRight(device);
}

export const SOKOBAN_JOURNEY_BOARD: ContentJourneyBoard = {
  edit,
  preview,
  solve,
};
