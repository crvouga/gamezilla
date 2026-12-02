import { afterEach, expect, test } from 'bun:test';
import { createMatchedGameReady } from '@libs/game-matchmaking-client-ts/use-matched-game-ready';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

const installed: (() => void)[] = [];
afterEach(() => {
  for (const release of installed.splice(0)) release();
});

function recorded(now: () => number): string[] {
  const outcomes: string[] = [];
  installed.push(
    installExperience(
      createExperienceRecorder({
        os: 'android',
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

const seen = {
  seeking: true,
  waiting: false,
  gameId: null,
  playable: false,
};

test('a pairing is timed from the new game arriving until it can be played', () => {
  let now = 0;
  const outcomes = recorded(() => now);
  const observe = createMatchedGameReady();
  observe({ ...seen, waiting: true, gameId: 'finished-yesterday' });
  now = 9_000;
  observe({ ...seen, waiting: true, gameId: 'finished-yesterday' });
  observe({ ...seen, gameId: 'new' });
  now = 10_200;
  observe({ ...seen, gameId: 'new', playable: true });
  observe({ ...seen, gameId: 'new', playable: true });
  expect(outcomes).toEqual(['good']);
  observe({ ...seen, waiting: true, gameId: 'new' });
  observe({ ...seen, gameId: 'next' });
  now = 16_000;
  observe({ ...seen, gameId: 'next', playable: true });
  expect(outcomes).toEqual(['good', 'bad']);
});

test('reopening a game, or watching someone else search, is not a pairing', () => {
  const outcomes = recorded(() => 0);
  const observe = createMatchedGameReady();
  observe({ ...seen, gameId: 'ongoing', playable: true });
  const watcher = createMatchedGameReady();
  watcher({ ...seen, seeking: false, waiting: true });
  watcher({ ...seen, seeking: false, gameId: 'theirs', playable: true });
  expect(outcomes).toEqual([]);
});
