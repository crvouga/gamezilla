import { afterEach, expect, test } from 'bun:test';
import type { PuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import { DEFAULT_PUZZLE_FEED_CONFIG } from '@libs/game-puzzle-shared-ts/feed-config';
import { SearchIcon } from '@pkgs/ui-root-client-ts/icons';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { FEED, mountSetup, none } from './puzzle-play-view-fixture';

afterEach(cleanup);

const shown = (testId: string): boolean =>
  screen.queryByTestId(testId) !== null;

const start = (): HTMLElement => screen.getByTestId('chess-puzzle-start');

test('ready: Start starts solving, and nothing is on a board until then', () => {
  let started = 0;
  mountSetup({ onStart: () => started++ });
  expect(shown('chess-puzzle-board-frame')).toBe(false);
  fireEvent.click(start());
  expect(started).toBe(1);
});

test('loading: Start waits for a puzzle to be picked', () => {
  mountSetup({ stage: 'loading' });
  expect(start().hasAttribute('disabled')).toBe(true);
});

test('offline: says puzzles need a connection', () => {
  mountSetup({ stage: 'offline' });
  expect(screen.getByTestId('chess-puzzle-offline').textContent).toContain(
    "You're offline"
  );
});

test('limited: the denial and what unlocks more', () => {
  let unlocked = 0;
  mountSetup({
    stage: 'limited',
    denial: {
      icon: SearchIcon,
      title: "You've hit today's puzzle limit",
      action: { label: 'Sign in', onPress: () => unlocked++ },
      dataSet: { testid: 'chess-puzzle-limit' },
    },
  });
  fireEvent.click(screen.getByTestId('chess-puzzle-limit-action'));
  expect(unlocked).toBe(1);
});

test('empty with filters: including played puzzles widens the feed', () => {
  let widened = 0;
  mountSetup({
    stage: 'empty',
    feed: {
      ...FEED,
      config: { ...DEFAULT_PUZZLE_FEED_CONFIG, themes: ['pin'] },
    },
    onIncludeAllPuzzles: () => widened++,
  });
  fireEvent.click(screen.getByTestId('chess-puzzle-empty-pool-action'));
  expect(widened).toBe(1);
  expect(shown('chess-puzzle-empty-pool-no-failed')).toBe(false);
});

test('empty with nothing failed: says why, in its own words', () => {
  mountSetup({
    stage: 'empty',
    feed: {
      ...FEED,
      config: { ...DEFAULT_PUZZLE_FEED_CONFIG, historyFilter: 'failed' },
    },
  });
  expect(shown('chess-puzzle-empty-pool-no-failed')).toBe(true);
});

test('waiting: a watcher waits for the host and has nothing to set', () => {
  mountSetup({ stage: 'waiting' });
  expect(shown('chess-puzzle-waiting-for-host')).toBe(true);
  expect(shown('chess-puzzle-start')).toBe(false);
  expect(shown('chess-puzzle-feed-pool')).toBe(false);
});

// regression: puzzle-feed-settings-unlabelled
test('every setting is inline, and each choice is applied as it is made', () => {
  const patches: Partial<PuzzleFeedConfig>[] = [];
  mountSetup({
    feed: {
      ...FEED,
      config: { ...DEFAULT_PUZZLE_FEED_CONFIG, themes: ['mate'] },
      onChange: (patch) => patches.push(patch),
    },
  });
  expect(screen.getByTestId('chess-puzzle-feed-pool').textContent).toBe(
    '12 matching · 40 local puzzles'
  );
  expect(screen.getByTestId('chess-puzzle-feed-target').textContent).toBe(
    'Target rating: 1500'
  );
  fireEvent.click(screen.getByTestId('chess-puzzle-feed-offset-increase'));
  fireEvent.click(screen.getByTestId('chess-puzzle-feed-mode-custom'));
  fireEvent.click(screen.getByTestId('chess-puzzle-feed-history-seen'));
  fireEvent.click(screen.getByTestId('chess-puzzle-feed-theme-pin'));
  fireEvent.click(
    screen.getByTestId('chess-puzzle-feed-auto-advance-immediate')
  );
  expect(patches).toEqual([
    { autoOffset: 50 },
    { mode: 'custom' },
    { historyFilter: 'seen' },
    { themes: ['mate', 'pin'] },
    { autoAdvance: 'immediate' },
  ]);
});

test('locked: a guest is told how to get an account, with no settings', () => {
  mountSetup({
    feed: {
      ...FEED,
      status: 'locked',
      denial: {
        icon: SearchIcon,
        title: 'Sign in to customize your feed',
        action: { label: 'Sign in', onPress: none },
        dataSet: { testid: 'chess-puzzle-feed-locked' },
      },
    },
  });
  expect(
    screen.getByTestId('chess-puzzle-feed-locked-action').textContent
  ).toBe('Sign in');
  expect(shown('chess-puzzle-feed-pool')).toBe(false);
  expect(shown('chess-puzzle-start')).toBe(true);
});
