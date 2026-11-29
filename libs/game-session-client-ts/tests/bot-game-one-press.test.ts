import { expect, test } from 'bun:test';
import { useGameSessionChoices } from '@libs/game-session-client-ts/use-game-session-choices';
import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { createMemo, createRoot } from 'solid-js';

/** What the room does with one choice: `'refuse'` answers it with a refusal. */
type Answer = (choice: GameSessionChoice) => 'refuse' | undefined;

/**
 * One person's choices against a room that applies them as the game's rules
 * do: a create opens a set-up of the person and a bot, readiness is recorded,
 * a start puts the game under way.
 */
function botChoices(options: {
  readonly current?: GameSession | null;
  readonly setup?: { readonly complete: boolean };
  readonly answer?: Answer;
  /** Runs once the room has opened the game a create asked for. */
  readonly onCreated?: (replace: (game: GameSession) => void) => void;
}) {
  let current: GameSession | null = options.current ?? null;
  let created = 0;
  const sent: GameSessionChoice[] = [];
  const room = {
    replace: (game: GameSession | null) => {
      current = game;
    },
    current: () => current,
  };
  const { choices, dispose } = createRoot((close) => ({
    dispose: close,
    choices: useGameSessionChoices({
      myId: () => 'alice',
      gameId: () => 'counting-race',
      current: () => current,
      latest: () => current,
      privateSetup: {
        has: () => options.setup !== undefined,
        draft: createMemo(() => 'arranged'),
        complete: () => options.setup?.complete === true,
      },
      send: async (choice) => {
        sent.push(choice);
        await Promise.resolve();
        if (options.answer?.(choice) === 'refuse') throw new Error('refused');
        if (choice.operation === 'create') {
          created += 1;
          current = newGameSession({
            id: `game-${created}`,
            creator: 'alice',
            position: 'initial',
            mode: 'vs-bot',
          });
          const id = current.id;
          options.onCreated?.(room.replace);
          return id;
        }
        if (current !== null && choice.operation === 'ready')
          current = { ...current, ready: ['white'] };
        if (current !== null && choice.operation === 'start')
          current = { ...current, status: 'active' };
        return null;
      },
    }),
  }));
  return { choices, dispose, sent, room };
}

const setUp = (over: Partial<GameSession> = {}): GameSession => ({
  ...newGameSession({
    id: 'set-up',
    creator: 'alice',
    position: 'initial',
    mode: 'vs-bot',
  }),
  ...over,
});

const operations = (sent: readonly GameSessionChoice[]): string[] =>
  sent.map((choice) => choice.operation);

// regression: bot-game-start-needs-six-taps
test('one press from nothing creates the bot game, makes its creator ready and starts it', async () => {
  const rig = botChoices({});
  try {
    await rig.choices.startBots();
    expect(rig.sent).toEqual([
      {
        operation: 'create',
        mode: 'vs-bot',
        game: 'counting-race',
        gameId: null,
        revision: 0,
      },
      { operation: 'ready', gameId: 'game-1', revision: 0 },
      { operation: 'start', gameId: 'game-1', revision: 0 },
    ]);
    expect(rig.room.current()?.status).toBe('active');
  } finally {
    rig.dispose();
  }
});

test('a double press starts one game', async () => {
  const rig = botChoices({});
  try {
    await Promise.all([rig.choices.startBots(), rig.choices.startBots()]);
    expect(operations(rig.sent)).toEqual(['create', 'ready', 'start']);
    // A press once the game is under way starts nothing more.
    await rig.choices.startBots();
    expect(operations(rig.sent)).toEqual(['create', 'ready', 'start']);
  } finally {
    rig.dispose();
  }
});

test('one press in a set-up makes its creator ready, then starts the set-up they saw', async () => {
  const rig = botChoices({ current: setUp({ revision: 3 }) });
  try {
    await rig.choices.startBots();
    expect(rig.sent).toEqual([
      { operation: 'ready', gameId: 'set-up', revision: 3 },
      { operation: 'start', gameId: 'set-up', revision: 3 },
    ]);
  } finally {
    rig.dispose();
  }
});

test('a creator who is already ready is only started', async () => {
  const rig = botChoices({ current: setUp({ ready: ['white'] }) });
  try {
    await rig.choices.startBots();
    expect(operations(rig.sent)).toEqual(['start']);
  } finally {
    rig.dispose();
  }
});

test('a refused start is reported, and the next press only starts', async () => {
  let refusals = 1;
  const rig = botChoices({
    answer: (choice) => {
      if (choice.operation !== 'start' || refusals === 0) return undefined;
      refusals -= 1;
      return 'refuse';
    },
  });
  try {
    await expect(rig.choices.startBots()).rejects.toThrow('refused');
    expect(rig.room.current()?.status).toBe('configuring');
    await rig.choices.startBots();
    expect(operations(rig.sent)).toEqual(['create', 'ready', 'start', 'start']);
    expect(rig.room.current()?.status).toBe('active');
  } finally {
    rig.dispose();
  }
});

test('a refused creation is reported, and the next press creates again', async () => {
  let refusals = 1;
  const rig = botChoices({
    answer: (choice) => {
      if (choice.operation !== 'create' || refusals === 0) return undefined;
      refusals -= 1;
      return 'refuse';
    },
  });
  try {
    await expect(rig.choices.startBots()).rejects.toThrow('refused');
    expect(rig.room.current()).toBeNull();
    await rig.choices.startBots();
    expect(operations(rig.sent)).toEqual([
      'create',
      'create',
      'ready',
      'start',
    ]);
  } finally {
    rig.dispose();
  }
});

test('a private setup still to arrange holds the start back', async () => {
  const rig = botChoices({ current: setUp(), setup: { complete: false } });
  try {
    await rig.choices.startBots();
    expect(rig.sent).toEqual([]);
  } finally {
    rig.dispose();
  }
});

test('an arranged private setup goes with the readiness the press gives', async () => {
  const rig = botChoices({ current: setUp(), setup: { complete: true } });
  try {
    await rig.choices.startBots();
    expect(rig.sent).toEqual([
      { operation: 'ready', setup: 'arranged', gameId: 'set-up', revision: 0 },
      { operation: 'start', gameId: 'set-up', revision: 0 },
    ]);
  } finally {
    rig.dispose();
  }
});

test('a game another choice opened first is never made ready or started in its place', async () => {
  const other = setUp({ id: 'someone-elses' });
  // The create is answered, and the room already shows another game.
  const rig = botChoices({ onCreated: (replace) => replace(other) });
  try {
    await rig.choices.startBots();
    expect(operations(rig.sent)).toEqual(['create']);
    expect(rig.room.current()).toEqual(other);
  } finally {
    rig.dispose();
  }
});

test('a game under way is never replaced or started again', async () => {
  const rig = botChoices({
    current: setUp({ status: 'active', ready: ['white'] }),
  });
  try {
    await rig.choices.startBots();
    expect(rig.sent).toEqual([]);
  } finally {
    rig.dispose();
  }
});

test('leaving the screen stops a start that has not finished', async () => {
  const rig = botChoices({});
  const starting = rig.choices.startBots();
  rig.dispose();
  await starting;
  expect(operations(rig.sent)).toEqual(['create']);
});
