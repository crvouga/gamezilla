import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { JOURNEY_WAIT_MS, tap } from './journey-gestures';

/** Finish cancellation, then dismiss its result before using the space. */
export async function dismissCancelledGameResult(ui: Driver): Promise<void> {
  await tap(ui, 'game-session-cancel-done');
  await tap(ui, 'game-result-close');
  await ui
    .get('game-result-close')
    .expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
}
