import { expect, test } from 'bun:test';
import type {
  CoachRemark,
  MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { NEW_MEMORY } from '../src/coach-conversation';
import { createCoachDialogue } from '../src/coach-dialogue';
import { CoachSession, type MoveContext } from '../src/coach-session';

const praise: CoachRemark = {
  topic: 'forks',
  tone: 'praise',
  mood: 'pleased',
  minimumTurns: 1,
  lines: ['Your knight attacks the queen and rook.'],
};
const danger: CoachRemark = {
  topic: 'threat mate',
  tone: 'guide',
  mood: 'alarmed',
  minimumTurns: 0,
  lines: ['Their queen threatens mate on g2.'],
};
const verdict: MoveVerdict = {
  side: 'white',
  ply: 3,
  grade: 'great',
  remarks: [praise],
  label: 'Nd5',
  firstSeatShare: 0.6,
  score: '1',
  accuracy: 99,
  better: null,
  mood: 'pleased',
  message: '',
};
const context: MoveContext = {
  turn: 2,
  ply: 4,
  side: 'white',
  viewerToMove: true,
  foundHint: false,
  dangers: [danger],
  verdicts: [verdict],
};

function session() {
  return new CoachSession(
    { read: () => NEW_MEMORY, write: () => {} },
    { recovered: () => praise, foundHint: () => praise }
  );
}

test('a threat wins over praise in both the bubble and the recorded response', () => {
  const coach = session();
  const result = coach.onMove(context);
  if (!result || typeof result === 'string' || !result.speech)
    throw new Error('Expected feedback');
  expect(result.message).toBe('Their queen threatens mate on g2.');
  const speak = createCoachDialogue();
  expect(speak(result.speech, 0).response).toBe('mateThreat');
  expect(speak(result.speech, 500).reason).toBe('global cooldown');
  expect(result.message).toBe('Their queen threatens mate on g2.');
});

test('a greeting and an ordinary observation stay readable without a spoken line', () => {
  const coach = session();
  expect(coach.begin('game', praise)?.speech).toBeNull();
  const result = coach.onMove({
    ...context,
    verdicts: [],
    dangers: [
      { ...danger, topic: 'development', lines: ['Both knights are active.'] },
    ],
  });
  if (!result || typeof result === 'string' || !result.speech)
    throw new Error('Expected feedback');
  expect(result.message).toBe('Both knights are active.');
  expect(createCoachDialogue()(result.speech, 0).reason).toBe(
    'no matching rule'
  );
});
