import { expect, test } from 'bun:test';
import { createCoachDialogue } from '../src/coach-dialogue';
import { coachRecordings, coachScript } from '../src/coach-script';

test('the first pass covers every situation and every script has a unique ready key', () => {
  const banks = Object.values(coachScript);
  const recordings = [...coachRecordings()];
  expect(recordings.slice(0, banks.length)).toEqual(
    banks.map(([first]) => first)
  );
  expect(recordings.length).toBe(banks.flat().length);
  for (const bank of banks) {
    expect(bank.length).toBeGreaterThanOrEqual(3);
    for (const line of bank) expect(recordings).toContain(line);
  }
});

test('nearby praise and advice expire, leaving a slot for the outcome', () => {
  const say = createCoachDialogue();
  expect(say('start', 0)).toBe("Let's play.");
  expect(say('strong', 3000)).toBeNull();
  expect(say('fork', 14000)).toBe('Two targets with one move.');
  expect(say('pin', 24000)).toBeNull();
  expect(say('threat', 29000)).toBe("What's under attack?");
  expect(say('loose', 36000)).toBeNull();
  expect(say('review', 40000)).toBeNull();
  expect(say('win', 45000)).toBe("Well played. That one's yours.");
  expect(say('start', 48000)).toBeNull();
  expect(say('start', 60000)).toBeNull();
  expect(say('start', 75000)).toBe('Here we go.');
});

test('skipped solves do not consume variations and related solves share a cooldown', () => {
  const say = createCoachDialogue();
  for (const [i, line] of coachScript.puzzle.entries()) {
    const now = i * 30000;
    expect(say('puzzle', now)).toBe(line);
    expect(say('puzzle', now + 5000)).toBeNull();
    expect(say('sequence', now + 24000)).toBeNull();
  }
  expect(say('puzzle', coachScript.puzzle.length * 30000)).toBe(
    coachScript.puzzle[0]
  );
});

test('a mate threat can follow praise but never talks over it', () => {
  const say = createCoachDialogue();
  say('strong', 0);
  expect(say('mateThreat', 3000)).toBeNull();
  expect(say('mateThreat', 5000)).toBe('How can you stop mate?');
  expect(say('threat', 16000)).toBeNull();
});
