import { expect, test } from 'bun:test';
import {
  createHistory,
  type DialogueQuery,
  selectResponse,
} from '@pkgs/dialogue-root-shared-ts/response-rules';
import {
  coachRecordings,
  coachScript,
} from '@pkgs/tts-root-shared-ts/coach-script';
import { createCoachDialogue } from '../src/coach-dialogue';
import { responseRules } from '../src/response-rules';

function selectResponseRule(query: DialogueQuery) {
  return selectResponse(
    query,
    responseRules,
    createHistory<keyof typeof coachScript>(),
    0
  ).rule;
}

test('the first pass covers every situation and every script has a unique ready key', () => {
  const groups = Object.values(coachScript);
  const recordings = [...coachRecordings()];
  expect(recordings.slice(0, groups.length)).toEqual(
    groups.map(([first]) => first)
  );
  expect(recordings.length).toBe(groups.flat().length);
  for (const group of groups) {
    expect(group.length).toBeGreaterThanOrEqual(3);
    for (const line of group) expect(recordings).toContain(line);
  }
});

const solve = { concept: 'puzzleSolved' };
const move = { concept: 'movePlayed', ownMove: true };
const review = {
  concept: 'moveReviewed',
  perspective: 'player',
  mistake: true,
};

test('each authored rule is reachable and every response group has a trigger', () => {
  for (const rule of responseRules)
    expect(selectResponseRule(rule.criteria)).toBe(rule);
  expect(new Set<string>(responseRules.map((rule) => rule.response))).toEqual(
    new Set(Object.keys(coachScript))
  );
});

test('priority resolves conflicts before specificity', () => {
  expect(selectResponseRule(solve)?.response).toBe('puzzle');
  expect(selectResponseRule({ ...solve, multipleMoves: true })?.response).toBe(
    'sequence'
  );
  expect(
    selectResponseRule({ ...solve, multipleMoves: true, retried: true })
      ?.response
  ).toBe('solvedAfterRetry');
  expect(
    selectResponseRule({
      concept: 'lessonCompleted',
      courseComplete: true,
      usedHint: true,
      retried: true,
    })?.response
  ).toBe('course');
  expect(
    selectResponseRule({ ...move, strong: true, topic: 'forks' })?.response
  ).toBe('fork');
});

test('all criteria must match, including explicit false values', () => {
  const query = { concept: 'moveReviewed', perspective: 'player' };
  expect(selectResponseRule(query)?.response).toBe('review');
  expect(selectResponseRule({ ...query, mistake: false })?.response).toBe(
    'reviewStrong'
  );
  expect(selectResponseRule(review)?.response).toBe('reviewAlternative');
  expect(selectResponseRule({ ...review, missedCapture: true })?.response).toBe(
    'reviewCapture'
  );
  expect(
    selectResponseRule({ ...review, missedCapture: true, missedMate: true })
      ?.response
  ).toBe('reviewMate');
  expect(
    selectResponseRule({
      ...review,
      missedMate: true,
      perspective: 'spectator',
    })?.response
  ).toBe('review');
});

test('unmatched events are silent and do not consume cooldowns', () => {
  const say = createCoachDialogue();
  expect(say({ concept: 'movePlayed', topic: 'threat mate' }, 0).reason).toBe(
    'no matching rule'
  );
  expect(
    say({ ...move, topic: 'threat mate', viewerToMove: false }, 0).text
  ).toBeNull();
  expect(
    say({ ...move, topic: 'threat mate', viewerToMove: true }, 0).text
  ).toBe('How can you stop mate?');
});

test('praise and advice expire, leaving a slot for the outcome', () => {
  const say = createCoachDialogue();
  const start = { concept: 'gameStarted' };
  expect(say(start, 0).text).toBe("Let's play.");
  expect(say({ ...move, strong: true }, 3000).reason).toBe('global cooldown');
  expect(say({ ...move, topic: 'forks' }, 14000).text).toBe(
    'Two targets with one move.'
  );
  expect(say({ ...move, topic: 'pins' }, 24000).reason).toBe('group cooldown');
  expect(
    say({ ...move, topic: 'threat', viewerToMove: true }, 29000).text
  ).toBe("What's under attack?");
  expect(say(review, 40000).reason).toBe('rate limit');
  expect(say({ concept: 'gameEnded', outcome: 'win' }, 45000).text).toBe(
    "Well played. That one's yours."
  );
  expect(say(start, 60000).text).toBeNull();
  expect(say(start, 75000).text).toBe('Here we go.');
});

test('response history belongs to the session and suppressed queries never consume a variation', () => {
  const say = createCoachDialogue();
  for (const [i, line] of coachScript.puzzle.entries()) {
    const now = i * 30000;
    expect(say(solve, now).text).toBe(line);
    expect(say(solve, now + 5000).text).toBeNull();
    expect(say({ ...solve, multipleMoves: true }, now + 24000).text).toBeNull();
  }
  expect(say(solve, coachScript.puzzle.length * 30000).text).toBe(
    coachScript.puzzle[0]
  );
  expect(createCoachDialogue()(solve, 0).text).toBe(coachScript.puzzle[0]);
});

test('a mate threat can follow praise but never talks over it', () => {
  const say = createCoachDialogue();
  const threat = {
    concept: 'movePlayed',
    viewerToMove: true,
    topic: 'threat mate',
  };
  say({ ...move, strong: true }, 0);
  expect(say(threat, 3000).text).toBeNull();
  expect(say(threat, 5000).text).toBe('How can you stop mate?');
  expect(say({ ...threat, topic: 'threat' }, 16000).text).toBeNull();
});

test('finishing a pack takes precedence over feedback for its final puzzle', () => {
  const say = createCoachDialogue();
  expect(
    say({ ...solve, retried: true, multipleMoves: true, packComplete: true }, 0)
      .response
  ).toBe('pack');
  expect(say(solve, 1000).text).toBeNull();
});
