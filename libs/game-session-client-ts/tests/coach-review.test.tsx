import { describe, expect, test } from 'bun:test';
import {
  type CoachReview,
  notableGrade,
  reviewRead,
} from '@libs/game-session-client-ts/coach-review-view';
import {
  reviewCue,
  useCoachReview,
} from '@libs/game-session-client-ts/use-coach-review';
import type {
  MoveGrade,
  MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { createRoot, flush } from 'solid-js';

function verdict(
  ply: number,
  grade: MoveGrade,
  over: Partial<MoveVerdict> = {}
): MoveVerdict {
  return {
    ply,
    side: ply % 2 === 1 ? 'white' : 'black',
    label: `m${ply}`,
    grade,
    firstSeatShare: 0.5,
    score: '0.0',
    accuracy: 100,
    better: null,
    message: '',
    mood: 'calm',
    remarks: [],
    ...over,
  };
}

function review(over: Partial<CoachReview> = {}): CoachReview {
  return {
    id: 'g',
    total: 2,
    verdicts: [verdict(1, 'best'), verdict(2, 'good')],
    sides: [
      { side: 'white', name: 'You', you: true },
      { side: 'black', name: 'Bot', you: false },
    ],
    summary: { message: 'A clean win.', mood: 'delighted' },
    pointed: null,
    onPoint: () => undefined,
    ...over,
  };
}

const slip = verdict(4, 'mistake', {
  better: { action: 'x', label: 'X', reason: 'It wins the knight.' },
});

function watchedReview(dispose: () => void) {
  const sought: number[] = [];
  const coach = useCoachReview(
    () => ({
      total: 4,
      verdicts: [],
      summary: { message: '', mood: 'calm' },
    }),
    () => 'g',
    () => [],
    (ply) => {
      sought.push(ply);
    }
  );
  return { coach, sought, dispose };
}

describe('the coach on a finished game', () => {
  test('is done when every move has been read', () => {
    expect(reviewRead(review({ verdicts: [verdict(1, 'best')] }))).toBe(false);
    expect(reviewRead(review())).toBe(true);
  });

  test('marks only the moves worth noticing', () => {
    expect(notableGrade(verdict(1, 'good'))).toBeUndefined();
    expect(notableGrade(verdict(1, 'miss'))).toBe('miss');
    expect(notableGrade(undefined)).toBeUndefined();
  });

  test('the better move is shown on the position before the one played, until another step', () => {
    const { coach, sought, dispose } = createRoot(watchedReview);
    coach.review()?.onPoint(slip);
    flush();
    expect(sought).toEqual([3]);
    expect(coach.pointed(3)).toBe('x');
    expect(coach.review()?.pointed).toMatchObject({
      ply: 3,
      label: 'X',
      reason: 'It wins the knight.',
    });
    expect(coach.pointed(4)).toBeNull();
    coach.seek(4);
    flush();
    expect(coach.pointed(3)).toBeNull();
    dispose();
  });
});

test('review questions respect perspective and need evidence for a missed capture', () => {
  const { sides } = review();
  const move = verdict(1, 'mistake');
  expect(reviewCue(move, [])).toBe('review');
  expect(reviewCue(move, sides)).toBe('reviewAlternative');
  expect(reviewCue(verdict(2, 'blunder'), sides)).toBe('reviewOpponent');
  expect(reviewCue(verdict(1, 'great'), sides)).toBe('reviewStrong');
  const remark = {
    topic: 'slip free piece',
    tone: 'critique',
    patience: 1,
    mood: 'kind',
    lines: ['Look again.'],
  } as const;
  expect(reviewCue({ ...move, remarks: [remark] }, sides)).toBe(
    'reviewCapture'
  );
  expect(
    reviewCue(
      { ...move, remarks: [{ ...remark, topic: 'slip missed mate' }] },
      sides
    )
  ).toBe('reviewMate');
});
