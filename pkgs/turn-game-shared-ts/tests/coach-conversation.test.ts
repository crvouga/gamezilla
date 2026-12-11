import { describe, expect, test } from 'bun:test';
import {
  afterSaying,
  type CoachConversation,
  inWords,
  isCoachMemory,
  NEW_CONVERSATION,
  NEW_MEMORY,
  remembering,
  standingWords,
  startingGame,
  worthSaying,
} from '@pkgs/turn-game-shared-ts/coach-conversation';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';

function remark(over: Partial<CoachRemark> = {}): CoachRemark {
  return {
    topic: 'fork',
    tone: 'guide',
    mood: 'calm',
    patience: 1,
    lines: ['one', 'two'],
    ...over,
  };
}

function critique(topic: string): CoachRemark {
  return remark({ topic, tone: 'critique' });
}

function saying(
  remarks: readonly (readonly [CoachRemark, number])[]
): CoachConversation {
  return remarks.reduce(
    (conversation, [said, turn]) => afterSaying(conversation, said, turn),
    NEW_CONVERSATION
  );
}

describe('when the coach speaks', () => {
  test('waits as many turns as a remark is patient', () => {
    const spoken = saying([[remark({ topic: 'greeting' }), 2]]);
    const patient = remark({ patience: 4 });
    expect(worthSaying([patient], spoken, 5)).toBeNull();
    expect(worthSaying([patient], spoken, 6)).toBe(patient);
  });

  test('says the most pressing thing, and only that', () => {
    const urgent = remark({ topic: 'mate', patience: 0 });
    expect(worthSaying([remark(), urgent], NEW_CONVERSATION, 3)).toBe(urgent);
  });

  test('an urgent remark may cut in on a turn already spoken for, but not on another', () => {
    const urgent = remark({ topic: 'mate', patience: 0 });
    expect(worthSaying([urgent], saying([[remark(), 3]]), 3)).toBe(urgent);
    expect(worthSaying([urgent], saying([[urgent, 3]]), 3)).toBeNull();
  });

  test('does not repeat what is worth saying once, unless it is about something else', () => {
    const knight = remark({ once: true, subject: 'n' });
    const spoken = saying([[knight, 1]]);
    expect(worthSaying([knight], spoken, 9)).toBeNull();
    const rook = remark({ once: true, subject: 'r' });
    expect(worthSaying([rook], spoken, 9)).toBe(rook);
  });

  test('lets a run of slips pass after two in a row', () => {
    const spoken = saying([
      [critique('a'), 1],
      [critique('b'), 2],
    ]);
    expect(worthSaying([critique('c')], spoken, 3)).toBeNull();
    expect(worthSaying([critique('c')], spoken, 5)).not.toBeNull();
    const mate = { ...critique('mate'), patience: 0 as const };
    expect(worthSaying([mate], spoken, 3)).toBe(mate);
  });
});

describe('what the coach remembers', () => {
  test('words a thing differently every time, from one game to the next', () => {
    const once = remembering(NEW_MEMORY, remark());
    expect(inWords(remark(), NEW_MEMORY).message).toBe('one');
    expect(inWords(remark(), once).message).toBe('two');
    expect(inWords(remark(), startingGame(once, 'next')).message).toBe('two');
  });

  test('has other words for a slip made again in the same game', () => {
    const again = remark({ again: ['not again'] });
    const spoken = saying([[again, 1]]);
    expect(inWords(again, NEW_MEMORY, spoken).message).toBe('not again');
    expect(inWords(again, NEW_MEMORY).message).toBe('one');
  });

  test('keeps count of slips, and forgives them game by game', () => {
    const twice = [critique('a'), critique('a')].reduce(
      remembering,
      NEW_MEMORY
    );
    expect(twice.habits).toEqual({ a: 2 });
    const next = startingGame(twice, 'next');
    expect(next.habits).toEqual({ a: 1 });
    expect(startingGame(next, 'next').habits).toEqual({ a: 1 });
    expect(startingGame(next, 'after that').habits).toEqual({});
  });

  test('reads back only what it wrote', () => {
    expect(isCoachMemory(remembering(NEW_MEMORY, critique('a')))).toBe(true);
    expect(isCoachMemory({ told: {}, habits: { a: 'x' }, game: '' })).toBe(
      false
    );
    expect(isCoachMemory(null)).toBe(false);
  });
});

test('a standing remark keeps its words for a while within a game', () => {
  const words = (turn: number) => standingWords(remark(), 'game', turn).message;
  expect(words(0)).toBe(words(5));
  expect(words(6)).not.toBe(words(5));
});
