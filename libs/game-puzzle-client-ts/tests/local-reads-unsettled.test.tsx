import { afterEach, expect, test } from 'bun:test';
import { PuzzleGameProvider } from '@libs/game-puzzle-client-ts/puzzle-game-context';
import { usePuzzleEntity } from '@libs/game-puzzle-client-ts/puzzle-play-queries';
import { useContentPackChoiceReady } from '@libs/game-puzzle-client-ts/use-content-pack-choice-ready';
import { usePuzzleProfileRatings } from '@libs/game-puzzle-client-ts/use-puzzle-profile-ratings';
import { puzzleOwnerKey } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { cleanup } from '@solidjs/testing-library';
import { PUZZLE_NAMESPACE, PUZZLE_TURN_GAMES } from './puzzle-turn-games';
import { slowLocalEngine } from './slow-local-engine';

afterEach(cleanup);

function mountPuzzleHook(
  local: ReturnType<typeof slowLocalEngine>,
  Probe: () => null
): void {
  renderWithI18n(() => (
    <TurnGamesProvider rules={PUZZLE_TURN_GAMES} presentations={[]}>
      <local.Provider>
        <PuzzleGameProvider gameId="puzzle-game" client={{ Board: () => null }}>
          <Probe />
        </PuzzleGameProvider>
      </local.Provider>
    </TurnGamesProvider>
  ));
}

test('the profile rating reports loading, not an unrated provisional player, until the read answers', () => {
  const local = slowLocalEngine({
    chess_puzzle_profiles: [
      {
        id: puzzleOwnerKey(PUZZLE_NAMESPACE, 'alice'),
        rating: 1900,
        rating_deviation: 60,
        deleted_at: null,
      },
    ],
  });
  let read: ReturnType<typeof usePuzzleProfileRatings> | undefined;
  mountPuzzleHook(local, () => {
    read = usePuzzleProfileRatings(() => 'alice');
    return null;
  });
  expect(read?.isLoading()).toBe(true);
  local.answer();
  expect(read?.isLoading()).toBe(false);
  expect(read?.profileRating()).toBe(1900);
  expect(read?.provisional()).toBe(false);
});

test('a puzzle is loading, and is not fetched from the server, until the local read answers', () => {
  const local = slowLocalEngine({
    chess_puzzles: [
      {
        id: 'p1',
        fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
        moves: 'a1a2',
        rating: 1500,
        rating_deviation: 80,
        themes: '[]',
        deleted_at: null,
      },
    ],
  });
  let entity: ReturnType<typeof usePuzzleEntity> | undefined;
  mountPuzzleHook(local, () => {
    entity = usePuzzleEntity(() => 'p1');
    return null;
  });
  expect(entity?.isLoading).toBe(true);
  expect(local.subscribed()).toEqual([]);
  local.answer();
  expect(entity?.isLoading).toBe(false);
  expect(entity?.rating).toBe(1500);
  expect(local.subscribed()).toEqual([]);
});

test('a pack choice is not ready until the pack edition read answers', () => {
  const local = slowLocalEngine({
    puzzle_content_revisions: [
      {
        id: 'published-pack',
        definition: JSON.stringify({
          items: [{ puzzleId: 'first', revisionId: 'first-puzzle' }],
        }),
        deleted_at: null,
      },
    ],
  });
  let ready: (() => boolean) | undefined;
  mountPuzzleHook(local, () => {
    ready = useContentPackChoiceReady(
      () => 'first-puzzle',
      () => 'published-pack'
    );
    return null;
  });
  expect(ready?.()).toBe(false);
  local.answer();
  expect(ready?.()).toBe(true);
});
