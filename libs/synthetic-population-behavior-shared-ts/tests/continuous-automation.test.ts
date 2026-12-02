import { expect, test } from 'bun:test';
import { SyntheticUserApplication } from '@libs/synthetic-population-behavior-shared-ts/synthetic-user-application';
import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { automationDriver } from './automation-driver';

const CONTINUOUS: GameAutomation<Driver> = {
  rules: {
    id: 'counting',
    initial: () => 'count:0',
    recognizes: (s) => s.startsWith('count:'),
  },
  continuous: {
    intervalMs: 100,
    choose: (position) => Number(position.slice(6)),
    parseInput: (value) =>
      typeof value === 'number' && value >= 0 ? value : null,
    perform: (ui, board, side, input) =>
      ui.get(`${board}-${side}-control`).input(String(input)),
  },
};

const CONTEXT = { paused: true, draining: true, elapsedMs: 0, sessionMs: 1 };

function ongoingGame(): Map<string, string> {
  return new Map([
    ['multiplayer-game:data-game-id', 'friday-game'],
    ['multiplayer-game:data-fen', 'count:0'],
    ['multiplayer-game:data-shown-position', 'count:3'],
    ['multiplayer-game:data-outcome', 'ongoing'],
    ['multiplayer-game:data-can-move', 'true'],
    ['multiplayer-seat-near:data-side', 'black'],
  ]);
}

/** Samples the displayed position once per cadence step, never as a move. */
async function sampleAtCadence(
  application: SyntheticUserApplication,
  attributes: Map<string, string>,
  clock: { now: number },
  actions: string[]
): Promise<void> {
  await application.tick(CONTEXT);
  expect(actions).toEqual(['multiplayer-board-black-control:3']);
  attributes.set('multiplayer-game:data-shown-position', 'count:4');
  clock.now = 99;
  await application.tick(CONTEXT);
  expect(actions).toHaveLength(1);
  clock.now = 100;
  await application.tick(CONTEXT);
  expect(actions).toEqual([
    'multiplayer-board-black-control:3',
    'multiplayer-board-black-control:4',
  ]);
  clock.now = 6000;
  attributes.set('multiplayer-game:data-shown-position', 'count:5');
  await application.tick(CONTEXT);
  expect(actions.at(-1)).toBe('multiplayer-board-black-control:5');
}

/** Stops input when the game no longer allows moves, then completes it. */
async function finishGame(run: {
  readonly application: SyntheticUserApplication;
  readonly attributes: Map<string, string>;
  readonly clock: { now: number };
  readonly actions: string[];
  readonly events: string[];
}): Promise<void> {
  const { application, attributes, clock, actions, events } = run;
  expect(events).not.toContain('MoveSubmitted');
  attributes.set('multiplayer-game:data-can-move', 'false');
  clock.now += 100;
  await application.tick(CONTEXT);
  expect(actions).toHaveLength(3);
  attributes.set('multiplayer-game:data-outcome', 'black');
  await application.tick({
    ...CONTEXT,
    paused: false,
    draining: false,
    sessionMs: 60_000,
  });
  expect(actions).toHaveLength(3);
  expect(events.filter((event) => event === 'GameCompleted')).toHaveLength(1);
}

test('continuous control samples the displayed position, respects cadence and never waits for a move acknowledgement', async () => {
  // regression: synthetic-continuous-input-is-treated-as-a-turn
  const clock = { now: 0 };
  const attributes = ongoingGame();
  const surface = automationDriver({
    visible: new Set([
      'multiplayer-game',
      'multiplayer-board',
      'multiplayer-colour',
    ]),
    attributes,
  });
  const events: string[] = [];
  const application = new SyntheticUserApplication(surface.driver, {
    games: [CONTINUOUS],
    clock: { now: () => clock.now },
    random: () => 0,
    username: 'cedar',
    emit: (event) => events.push(event.name),
  });
  application.authenticated();
  try {
    await sampleAtCadence(application, attributes, clock, surface.actions);
    await finishGame({
      application,
      attributes,
      clock,
      actions: surface.actions,
      events,
    });
  } finally {
    application.close();
  }
});
