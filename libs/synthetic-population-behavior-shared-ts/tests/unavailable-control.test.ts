import { expect, test } from 'bun:test';
import { SyntheticUserApplication } from '@libs/synthetic-population-behavior-shared-ts/synthetic-user-application';
import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { automationDriver } from './automation-driver';

const WAITING = [{ gameId: 'counting', timeControl: 'counting/5+0' }];

/** One activity of a Synthetic User a person waits for, on a screen showing `visible`. */
async function activityOn(visible: Set<string>): Promise<ApplicationEvent[]> {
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
      waitingOpponents: WAITING,
    });
  } finally {
    application.close();
  }
  return events;
}

// regression: synthetic-user-stuck-screen-reports-opened-spaces
test('a Synthetic User on a screen with none of its controls says which one it lacked, and for what', async () => {
  // The literal case: the app's crash screen, which has no control it uses.
  const events = await activityOn(new Set());
  expect(events.map((event) => event.name)).not.toContain('OpenedSpaces');
  expect(events.at(-1)).toMatchObject({
    name: 'ControlUnavailable',
    action: Handles.tabSpaces,
    context: { decision: 'matchmaking', game: 'counting' },
  });
});

test('a Synthetic User that does get back to Spaces says it opened Spaces', async () => {
  const events = await activityOn(new Set([Handles.tabSpaces]));
  expect(events.map((event) => event.name)).not.toContain('ControlUnavailable');
  expect(events.at(-1)).toMatchObject({
    name: 'OpenedSpaces',
    action: Handles.tabSpaces,
  });
});
