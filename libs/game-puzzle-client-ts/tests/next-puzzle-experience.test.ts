import { afterEach, expect, test } from 'bun:test';
import {
  createPuzzleReadinessTiming,
  timeNextPuzzle,
} from '@libs/game-puzzle-client-ts/puzzle-readiness-timing';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

const releases: (() => void)[] = [];
afterEach(() => {
  for (const release of releases.splice(0)) release();
});

function recorded(now: () => number): string[] {
  const outcomes: string[] = [];
  releases.push(
    installExperience(
      createExperienceRecorder({
        os: 'desktop',
        now,
        metric: (_value, dimensions) => {
          outcomes.push(dimensions['app.outcome'] ?? '');
          return true;
        },
      })
    )
  );
  return outcomes;
}

test('a Next press and the move on it requests are one wait, ended by a playable board', () => {
  let now = 0;
  const outcomes = recorded(() => now);
  const timing = createPuzzleReadinessTiming(() => now);
  timeNextPuzzle(
    timing,
    () => 'first',
    () => timing.moveOn('first')
  )();
  now = 200;
  timing.board('second', false);
  expect(outcomes).toEqual([]);
  now = 450;
  timing.board('second', true);
  timing.board('second', true);
  expect(outcomes).toEqual(['good']);
});

test('an automatic move on that is slow to show the next puzzle is late', () => {
  let now = 0;
  const outcomes = recorded(() => now);
  const timing = createPuzzleReadinessTiming(() => now);
  timing.moveOn('solved');
  now = 1_400;
  timing.board('next', true);
  expect(outcomes).toEqual(['bad']);
});
