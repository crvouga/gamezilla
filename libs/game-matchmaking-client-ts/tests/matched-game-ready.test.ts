import { afterEach, expect, test } from 'bun:test';
import { createMatchedGameReady } from '@libs/game-matchmaking-client-ts/use-matched-game-ready';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

const silent = { play: () => undefined };

function listening() {
  const heard: string[] = [];
  return { heard, port: { play: (cue: string) => heard.push(cue) } };
}

let release: (() => void) | undefined;
afterEach(() => release?.());

function recorded(now: () => number): string[] {
  const outcomes: string[] = [];
  release = installExperience(
    createExperienceRecorder({
      os: 'android',
      now,
      metric: (_value, dimensions) => {
        outcomes.push(dimensions['app.outcome'] ?? '');
        return true;
      },
    })
  );
  return outcomes;
}

const seen = {
  seeking: true,
  waiting: false,
  settled: true,
  gameId: null as string | null,
  playable: false,
};

test('a pairing is timed from the new game arriving until it can be played', () => {
  let now = 0;
  const outcomes = recorded(() => now);
  const observe = createMatchedGameReady(silent);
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
  const observe = createMatchedGameReady(silent);
  observe({ ...seen, gameId: 'ongoing', playable: true });
  const watcher = createMatchedGameReady(silent);
  watcher({ ...seen, seeking: false, waiting: true });
  watcher({ ...seen, seeking: false, gameId: 'theirs', playable: true });
  expect(outcomes).toEqual([]);
});

test('starting a search is heard once, finding the opponent is heard once', () => {
  const { heard, port } = listening();
  const observe = createMatchedGameReady(port);
  observe({ ...seen, gameId: 'finished-yesterday' });
  expect(heard).toEqual([]);
  observe({ ...seen, waiting: true, gameId: 'finished-yesterday' });
  observe({ ...seen, waiting: true, gameId: 'finished-yesterday' });
  expect(heard).toEqual(['searching']);
  observe({ ...seen, gameId: 'new' });
  observe({ ...seen, gameId: 'new', playable: true });
  expect(heard).toEqual(['searching', 'match-found']);
});

test('reopening a search already under way, or one still loading, is silent', () => {
  const { heard, port } = listening();
  const observe = createMatchedGameReady(port);
  observe({ ...seen, settled: false });
  observe({ ...seen, waiting: true, settled: false });
  observe({ ...seen, waiting: true });
  observe({ ...seen, waiting: true });
  expect(heard).toEqual([]);
});

test("someone else's search is never heard", () => {
  const { heard, port } = listening();
  const observe = createMatchedGameReady(port);
  observe({ ...seen, seeking: false });
  observe({ ...seen, seeking: false, waiting: true });
  observe({ ...seen, seeking: false, gameId: 'theirs', playable: true });
  expect(heard).toEqual([]);
});
