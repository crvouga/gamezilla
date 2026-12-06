import { pressBackUntilVisible } from '@libs/harness-ts/driver-gestures';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  check,
  expectVisible,
  JOURNEY_WAIT_MS,
  openGameSetupInSpace,
  tap,
} from './journey-gestures';
import { hostDeferringEnd } from './journey-space';
import type { JourneyWorld } from './journey-types';

const { Given, When, Then } = stepsFor<JourneyWorld>();

Given(
  'a host has set up Quoridor with an open second seat on a fresh device',
  async (w) => {
    await w.journey.open('anonymous');
    await hostDeferringEnd(w);
    await w.journey.act('setUpQuoridor', async (ui) => {
      await openGameSetupInSpace(ui, 'quoridor', 'vs-human');
      await tap(ui, 'game-session-create');
      await expectVisible(ui, 'game-session-setup-seats');
    });
  }
);

When('they choose Pong and reopen their space', async (w) => {
  const link = await w.journey.spaceLink();
  await w.journey.act('openPongSetup', async (ui) => {
    await pressBackUntilVisible(ui, Handles.gameMenu('pong'), JOURNEY_WAIT_MS);
    await openGameSetupInSpace(ui, 'pong', 'vs-human');
    await expectVisible(ui, 'play-friend-mode');
  });
  await w.journey.reopen();
  await w.journey.openLink(link);
});

export async function offerPong(ui: Driver): Promise<void> {
  const choice = Handles.gameChoice('vs-bot');
  await ui.get('play-friend-mode').wait('visible', {
    timeoutMs: JOURNEY_WAIT_MS,
    visibleOr: [choice],
  });
  await pressBackUntilVisible(ui, choice, JOURNEY_WAIT_MS);
  await tap(ui, choice);
  await expectVisible(ui, 'game-session-start');
}

Then('they can start Pong against a bot', (w) =>
  w.journey.act('offerPong', offerPong)
);

Then('choosing the Pong bot brings them to their paddle on the court', (w) =>
  w.journey.act('playPongBot', async (ui) => {
    await tap(ui, 'game-session-start');
    await expectVisible(ui, 'game-session-board');
    await ui
      .get('game-session-versus')
      .expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
    const paddle = ui.get('game-session-board-first-paddle');
    check(
      (await paddle.attribute('data-controlled')) === 'true',
      'the host cannot move the left Pong paddle'
    );
    await ui.get('game-session-reopen').expect.hidden();
  })
);
