import { describe, expect, test } from 'bun:test';
import {
  type CoachConversation,
  isCoachMemory,
  NEW_CONVERSATION,
  NEW_MEMORY,
  recordRemark,
  remarkText,
  remembering,
  selectRemark,
  standingWords,
  startingGame,
} from '@pkgs/game-coach-shared-ts/coach-conversation';
import type { CoachRemark } from '@pkgs/turn-game-shared-ts/game-coach';

function remark(over: Partial<CoachRemark> = {}): CoachRemark {
  return {
    topic: 'fork',
    tone: 'guide',
    mood: 'calm',
    minimumTurns: 1,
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
    (conversation, [said, turn]) => recordRemark(conversation, said, turn),
    NEW_CONVERSATION
  );
}

describe('when the coach speaks', () => {
  test('waits as many turns as a remark is patient', () => {
    const spoken = saying([[remark({ topic: 'greeting' }), 2]]);
    const patient = remark({ minimumTurns: 4 });
    expect(selectRemark([patient], spoken, 5)).toBeNull();
    expect(selectRemark([patient], spoken, 6)).toBe(patient);
  });

  test('says the most pressing thing, and only that', () => {
    const urgent = remark({ topic: 'mate', minimumTurns: 0 });
    expect(selectRemark([remark(), urgent], NEW_CONVERSATION, 3)).toBe(urgent);
  });

  test('an urgent remark may cut in on a turn already spoken for, but not on another', () => {
    const urgent = remark({ topic: 'mate', minimumTurns: 0 });
    expect(selectRemark([urgent], saying([[remark(), 3]]), 3)).toBe(urgent);
    expect(selectRemark([urgent], saying([[urgent, 3]]), 3)).toBeNull();
  });

  test('does not repeat what is worth saying once, unless it is about something else', () => {
    const knight = remark({ once: true, subject: 'n' });
    const spoken = saying([[knight, 1]]);
    expect(selectRemark([knight], spoken, 9)).toBeNull();
    const rook = remark({ once: true, subject: 'r' });
    expect(selectRemark([rook], spoken, 9)).toBe(rook);
  });

  test('lets a run of slips pass after two in a row', () => {
    const spoken = saying([
      [critique('a'), 1],
      [critique('b'), 2],
    ]);
    expect(selectRemark([critique('c')], spoken, 3)).toBeNull();
    expect(selectRemark([critique('c')], spoken, 5)).not.toBeNull();
    const mate = { ...critique('mate'), minimumTurns: 0 as const };
    expect(selectRemark([mate], spoken, 3)).toBe(mate);
  });
});

describe('what the coach remembers', () => {
  test('words a thing differently every time, from one game to the next', () => {
    const once = remembering(NEW_MEMORY, remark());
    expect(remarkText(remark(), NEW_MEMORY)).toBe('one');
    expect(remarkText(remark(), once)).toBe('two');
    expect(remarkText(remark(), startingGame(once, 'next'))).toBe('two');
  });

  test('has other words for a slip made again in the same game', () => {
    const again = remark({ repeatLines: ['not again'] });
    const spoken = saying([[again, 1]]);
    expect(remarkText(again, NEW_MEMORY, spoken)).toBe('not again');
    expect(remarkText(again, NEW_MEMORY)).toBe('one');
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
