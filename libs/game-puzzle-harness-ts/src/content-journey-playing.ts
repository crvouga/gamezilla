import type { ContentJourneyDevice } from './content-journey-device';
import {
  contentAttribute,
  contentExpectText,
  contentTap,
  showContentHome,
} from './content-journey-device';

/**
 * The attempt a pack's tile, its next puzzle or a published puzzle's row
 * just opened; on a published puzzle's own page, a new one started there.
 */
export async function startJourneyAttempt(
  device: ContentJourneyDevice
): Promise<string> {
  await device.ui
    .get('content-attempt')
    .wait('visible', { ...device, visibleOr: ['content-start-attempt'] });
  if (!(await device.ui.get('content-attempt').isVisible())) {
    await contentTap(device, 'content-start-attempt');
    await contentTap(device, 'content-continue-attempt');
  }
  return contentAttribute(device, 'content-attempt', 'data-attemptid');
}

/** Reopens a saved attempt from History and stats, unfinished or solved. */
export async function openJourneyAttempt(
  device: ContentJourneyDevice,
  id: string
): Promise<void> {
  await contentTap(device, `content-attempt-${id}`);
  if (
    (await contentAttribute(device, 'content-attempt', 'data-attemptid')) !== id
  )
    throw new Error('The saved attempt did not reopen at its own identity');
}

/** The board's own status line says the last move is kept. */
export async function waitForJourneyPosition(
  device: ContentJourneyDevice
): Promise<void> {
  await device.ui
    .get('content-position-save-status')
    .expect.text('Progress saved on this device.', { ...device, exact: false });
}

/**
 * Reads the attempt's completion record on its progress screen, then
 * returns to the board.
 */
export async function expectJourneyCompletion(
  device: ContentJourneyDevice,
  text: string
): Promise<void> {
  await contentExpectText(device, 'content-attempt-complete', text);
  await showContentHome(device);
}

export async function restartJourneyAttempt(
  device: ContentJourneyDevice
): Promise<string> {
  await contentTap(device, 'content-restart');
  await contentTap(device, 'content-restart-confirm');
  await contentTap(device, 'content-restart-dismiss');
  // Dismissing the saved outcome puts the fresh attempt on the board.
  await device.ui.get('content-restart-dismiss').wait('hidden', device);
  return contentAttribute(device, 'content-attempt', 'data-attemptid');
}
