import { expect, test } from 'bun:test';
import { SyntheticUserApplication } from '@libs/synthetic-population-behavior-shared-ts/synthetic-user-application';
import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import type { OpponentDemand } from '@libs/synthetic-population-shared-ts/decision-policy';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { automationDriver } from './automation-driver';

const WAITING: OpponentDemand = {
  gameId: 'counting',
  timeControl: 'counting/5+0',
};

/** One activity of a Synthetic User on a screen showing `visible`, with `waiting` people. */
async function activityOn(
  visible: Set<string>,
  waiting: readonly OpponentDemand[]
): Promise<ApplicationEvent[]> {
  const events: ApplicationEvent[] = [];
  const application = new SyntheticUserApplication(
    automationDriver({ visible }).driver,
    {
      clock: { now: () => 0 },
      random: () => 0.5,
      username: 'cedar',
      games: [],
      emit: (event) => events.push(event),
    }
  );
  application.authenticated();
  try {
    await application.tick({
      paused: false,
      draining: false,
      elapsedMs: 0,
      sessionMs: 60_000,
      waitingOpponents: waiting,
    });
  } finally {
    application.close();
  }
  return events;
}

// regression: synthetic-user-stuck-screen-reports-opened-spaces
test('a Synthetic User on a screen with none of its controls says which one it lacked, and for what', async () => {
  // The literal case: the app's crash screen, which has no control it uses.
  const events = await activityOn(new Set(), [WAITING]);
  expect(events.map((event) => event.name)).not.toContain('OpenedSpaces');
  expect(events.at(-1)).toMatchObject({
    name: 'ControlUnavailable',
    action: Handles.tabSpaces,
    context: { decision: 'matchmaking', game: 'counting' },
  });
});

test('a Synthetic User that does get back to Spaces says it opened Spaces', async () => {
  const events = await activityOn(new Set([Handles.tabSpaces]), []);
  expect(events.map((event) => event.name)).not.toContain('ControlUnavailable');
  expect(events.at(-1)).toMatchObject({
    name: 'OpenedSpaces',
    action: Handles.tabSpaces,
  });
});

test("a Synthetic User that cannot look for a waiting person's game and match choice says so before it does anything else", async () => {
  // No way to the person's game is on screen, only the way back to Spaces.
  const events = await activityOn(new Set([Handles.tabSpaces]), [WAITING]);
  expect(events.slice(-2)).toMatchObject([
    {
      name: 'ControlUnavailable',
      action: Handles.gameMenu('counting'),
      context: {
        decision: 'matchmaking',
        game: 'counting',
        timeControl: 'counting/5+0',
      },
    },
    { name: 'OpenedSpaces', action: Handles.tabSpaces },
  ]);
});
