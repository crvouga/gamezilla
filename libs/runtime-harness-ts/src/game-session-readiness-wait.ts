import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  publicJourneyText,
  publicJourneyVisible,
} from './journey-failure-context';
import {
  expectVisible,
  JOURNEY_WAIT_MS,
  settlesWithin,
  tap,
} from './journey-gestures';

export const OWN_BLACK_SEAT = 'game-session-black-you';

export async function expectBlackAccepted(ui: Driver): Promise<void> {
  try {
    await expectVisible(ui, OWN_BLACK_SEAT);
  } catch (cause) {
    const participant = await publicJourneyVisible(ui, OWN_BLACK_SEAT);
    const invited = await publicJourneyVisible(
      ui,
      'game-session-black-invitation'
    );
    const context = {
      choiceFailure: await publicJourneyText(ui, 'game-session-error'),
      role:
        participant === true
          ? 'black participant'
          : invited === true
            ? 'invited to black'
            : 'unknown',
      connectionNeeded: await publicJourneyVisible(
        ui,
        'game-session-connection-needed'
      ),
      status: await publicJourneyText(ui, 'game-session-status'),
    };
    throw new Error(
      `${String(cause)}; ${OWN_BLACK_SEAT} expect.visible; ${JSON.stringify(context)}`,
      { cause }
    );
  }
}

const TAKE_ATTEMPTS = 3;
const TAKE_SETTLE_MS = 5_000;

async function chooseWhenConnected(ui: Driver, control: string): Promise<void> {
  await ui.get(control).expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  await ui
    .get('game-session-connection-needed')
    .expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
  await tap(ui, control);
}

export async function takeBlack(ui: Driver, control: string): Promise<void> {
  const release = ui.get(OWN_BLACK_SEAT);
  for (let attempt = 1; attempt < TAKE_ATTEMPTS; attempt += 1) {
    if (await release.isVisible()) return;
    await chooseWhenConnected(ui, control);
    if (
      await settlesWithin(() =>
        release.expect.visible({ timeoutMs: TAKE_SETTLE_MS })
      )
    )
      return;
  }
  if (!(await release.isVisible())) await chooseWhenConnected(ui, control);
  await expectBlackAccepted(ui);
}
