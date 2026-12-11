import { describe, expect, test } from 'bun:test';
import {
  type CoachReview,
  notableGrade,
  reviewHeadline,
  reviewRead,
} from '@libs/game-session-client-ts/coach-review-view';
import { useCoachReview } from '@libs/game-session-client-ts/use-coach-review';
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
    comment: '',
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
    pointed: null,
    onPoint: () => undefined,
    ...over,
  };
}

const slip = verdict(4, 'mistake', { better: { action: 'x', label: 'X' } });

function watchedReview(dispose: () => void) {
  const sought: number[] = [];
  const coach = useCoachReview(
    () => ({ total: 4, verdicts: [] }),
    () => 'g',
    () => [],
    (ply) => {
      sought.push(ply);
    }
  );
  return { coach, sought, dispose };
}

describe('the coach on a finished game', () => {
  test('waits for the whole game before it sums it up', () => {
    const reading = review({ verdicts: [verdict(1, 'best')] });
    expect(reviewRead(reading)).toBe(false);
    expect(reviewHeadline(reading)).toContain('moment');
    expect(reviewHeadline(review())).toContain('100% accuracy');
  });

  test("counts only the viewer's own moments, and names no accuracy to a watcher", () => {
    const verdicts = [verdict(1, 'blunder'), verdict(2, 'blunder')];
    expect(reviewHeadline(review({ verdicts }))).toContain('1 key moment.');
    const watched = review({
      verdicts,
      sides: [{ side: 'white', name: 'White', you: false }],
    });
    expect(reviewHeadline(watched)).toBe("Let's look at 2 key moments.");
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
    expect(coach.pointed(4)).toBeNull();
    coach.seek(4);
    flush();
    expect(coach.pointed(3)).toBeNull();
    dispose();
  });
});
