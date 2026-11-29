import { expect, test } from 'bun:test';
import { useGameSessionChoices } from '@libs/game-session-client-ts/use-game-session-choices';
import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import fc from 'fast-check';
import { createMemo, createRoot } from 'solid-js';

/** What the room does with one choice: `'refuse'` answers it with a refusal. */
type Answer = (choice: GameSessionChoice) => 'refuse' | undefined;

/**
 * One person's choices against a room that applies them as the game's rules
 * do: a create opens a table whose other seats are open, and an invitation
 * reserves its seat for the person invited.
 */
function friendChoices(options: {
  readonly current?: GameSession | null;
  readonly sides?: readonly GameSide[];
  readonly answer?: Answer;
  /** Runs once the room has opened the table a create asked for. */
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
        has: () => false,
        draft: createMemo(() => ''),
        complete: () => true,
      },
      send: async (choice) => {
        sent.push(choice);
        await Promise.resolve();
        if (options.answer?.(choice) === 'refuse') throw new Error('refused');
        if (choice.operation === 'create') {
          created += 1;
          current = newGameSession({
            id: `table-${created}`,
            creator: 'alice',
            position: 'initial',
            mode: 'vs-human',
            ...(options.sides === undefined ? {} : { sides: options.sides }),
          });
          const id = current.id;
          options.onCreated?.(room.replace);
          return id;
        }
        if (current !== null && choice.operation === 'invite')
          current = {
            ...current,
            [choice.side]: { kind: 'invitation', person: choice.person },
          };
        return null;
      },
    }),
  }));
  return { choices, dispose, sent, room };
}

const table = (over: Partial<GameSession> = {}): GameSession => ({
  ...newGameSession({
    id: 'table',
    creator: 'alice',
    position: 'initial',
    mode: 'vs-human',
  }),
  ...over,
});

const operations = (sent: readonly GameSessionChoice[]): string[] =>
  sent.map((choice) => choice.operation);

// regression: play-friend-challenge-needs-five-taps
test('one press on a person opens a table and invites them to its open seat', async () => {
  const rig = friendChoices({});
  try {
    await rig.choices.challenge('bob');
    expect(rig.sent).toEqual([
      {
        operation: 'create',
        mode: 'vs-human',
        game: 'counting-race',
        gameId: null,
        revision: 0,
      },
      {
        operation: 'invite',
        side: 'black',
        person: 'bob',
        gameId: 'table-1',
        revision: 0,
      },
    ]);
    expect(rig.room.current()?.black).toEqual({
      kind: 'invitation',
      person: 'bob',
    });
  } finally {
    rig.dispose();
  }
});

test('a double press invites one person to one table', async () => {
  const rig = friendChoices({});
  try {
    await Promise.all([
      rig.choices.challenge('bob'),
      rig.choices.challenge('carol'),
    ]);
    expect(operations(rig.sent)).toEqual(['create', 'invite']);
    expect(rig.room.current()?.black.person).toBe('bob');
    // A press once the table is set up opens nothing more.
    await rig.choices.challenge('carol');
    expect(operations(rig.sent)).toEqual(['create', 'invite']);
  } finally {
    rig.dispose();
  }
});

test('a game for several invites the person to its first open seat', async () => {
  const rig = friendChoices({ sides: ['white', 'black', 'red', 'blue'] });
  try {
    await rig.choices.challenge('bob');
    expect(rig.sent[1]).toMatchObject({ operation: 'invite', side: 'black' });
    expect(rig.room.current()?.red.kind).toBe('open');
  } finally {
    rig.dispose();
  }
});

test('a refused invitation is reported and leaves the table open', async () => {
  const rig = friendChoices({
    answer: (choice) => (choice.operation === 'invite' ? 'refuse' : undefined),
  });
  try {
    await expect(rig.choices.challenge('bob')).rejects.toThrow('refused');
    expect(rig.room.current()?.status).toBe('configuring');
    expect(rig.room.current()?.black.kind).toBe('open');
  } finally {
    rig.dispose();
  }
});

test('a refused table is reported, and the next press opens one', async () => {
  let refusals = 1;
  const rig = friendChoices({
    answer: (choice) => {
      if (choice.operation !== 'create' || refusals === 0) return undefined;
      refusals -= 1;
      return 'refuse';
    },
  });
  try {
    await expect(rig.choices.challenge('bob')).rejects.toThrow('refused');
    expect(rig.room.current()).toBeNull();
    await rig.choices.challenge('bob');
    expect(operations(rig.sent)).toEqual(['create', 'create', 'invite']);
  } finally {
    rig.dispose();
  }
});

test('a table another choice opened first is never invited to in its place', async () => {
  const other = table({ id: 'someone-elses' });
  const rig = friendChoices({ onCreated: (replace) => replace(other) });
  try {
    await rig.choices.challenge('bob');
    expect(operations(rig.sent)).toEqual(['create']);
    expect(rig.room.current()).toEqual(other);
  } finally {
    rig.dispose();
  }
});

test('a table being set up or a game under way is never replaced', async () => {
  for (const status of ['configuring', 'active'] as const) {
    const rig = friendChoices({ current: table({ status }) });
    try {
      await rig.choices.challenge('bob');
      expect(rig.sent).toEqual([]);
    } finally {
      rig.dispose();
    }
  }
});

test('a new table follows a finished game', async () => {
  const rig = friendChoices({ current: table({ status: 'completed' }) });
  try {
    await rig.choices.challenge('bob');
    expect(operations(rig.sent)).toEqual(['create', 'invite']);
  } finally {
    rig.dispose();
  }
});

test('leaving the screen stops a challenge that has not finished', async () => {
  const rig = friendChoices({});
  const challenging = rig.choices.challenge('bob');
  rig.dispose();
  await challenging;
  expect(operations(rig.sent)).toEqual(['create']);
});

type Refusal = 'none' | 'create' | 'invite';

test('a challenge only ever invites its person to the table its own create opened', async () => {
  await assertProperty(
    'challenges open at most one table and invite only to it',
    fc.asyncProperty(
      fc.array(fc.constantFrom('bob', 'carol', 'dave'), {
        minLength: 1,
        maxLength: 4,
      }),
      fc.constantFrom<Refusal>('none', 'create', 'invite'),
      fc.boolean(),
      fc.constantFrom<readonly GameSide[]>(
        ['white', 'black'],
        ['white', 'black', 'red'],
        ['white', 'black', 'red', 'blue']
      ),
      async (people, refusal, replaced, sides) => {
        const other = table({ id: 'someone-elses' });
        const rig = friendChoices({
          sides,
          answer: (choice) =>
            choice.operation === refusal ? 'refuse' : undefined,
          ...(replaced
            ? {
                onCreated: (replace: (game: GameSession) => void) =>
                  replace(other),
              }
            : {}),
        });
        try {
          // Every press lands before the room answers the first.
          await Promise.allSettled(
            people.map((person) => rig.choices.challenge(person))
          );
          const creates = rig.sent.filter(
            (choice) => choice.operation === 'create'
          );
          const invites = rig.sent.filter(
            (choice) => choice.operation === 'invite'
          );
          expect(creates).toHaveLength(1);
          expect(rig.sent.length).toBe(creates.length + invites.length);
          const invited = refusal !== 'create' && !replaced;
          expect(invites).toHaveLength(invited ? 1 : 0);
          for (const invite of invites)
            expect(invite).toEqual({
              operation: 'invite',
              side: 'black',
              person: people[0] as string,
              gameId: 'table-1',
              revision: 0,
            });
        } finally {
          rig.dispose();
        }
      }
    )
  );
});
