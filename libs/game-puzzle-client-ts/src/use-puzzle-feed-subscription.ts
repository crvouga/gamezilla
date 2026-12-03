import type {
  PuzzleFeedConfig,
  PuzzlePoolRange,
} from '@libs/game-puzzle-shared-ts/feed-config';
import {
  puzzleNearestRating,
  puzzlePoolRangesForRating,
} from '@libs/game-puzzle-shared-ts/feed-config';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';
import { useEffectivePuzzleRatingFor } from './use-effective-puzzle-rating';

const POOL_QUERY_NAME = 'chessPuzzlePool';
const NEAREST_QUERY_NAME = 'chessPuzzleNearest';

function rangesKey(ranges: readonly PuzzlePoolRange[]): string {
  return ranges.map((r) => `${r.ratingMin}-${r.ratingMax}`).join(',');
}

export function usePuzzleFeedSubscription(
  config: Accessor<PuzzleFeedConfig>
): Accessor<boolean> {
  const sync = useSyncEngineInstance();
  const { namespace } = usePuzzleGame();
  const scope = namespace === '' ? {} : { namespace };
  const { rating, isLoading } = useEffectivePuzzleRatingFor(config);
  const ranges = createMemo(() => puzzlePoolRangesForRating(rating()), {
    equals: (a, b) => rangesKey(a) === rangesKey(b),
  });
  const nearestRating = createMemo(() => puzzleNearestRating(rating()));
  const [poolReady, setPoolReady] = createSignal((): boolean => {
    ranges();
    nearestRating();
    return false;
  });
  createEffect(
    () => (isLoading() ? null : { bands: ranges(), nearest: nearestRating() }),
    (settled) => {
      if (settled === null) return;
      const { bands, nearest } = settled;
      const handle = sync.subscribeQueries([
        ...bands.map((range) => ({
          name: POOL_QUERY_NAME,
          params: { ...range, ...scope },
        })),
        { name: NEAREST_QUERY_NAME, params: { rating: nearest, ...scope } },
      ]);
      let live = true;
      void handle.ready.then((ready) => {
        if (live && ready) setPoolReady(true);
      });
      return () => {
        live = false;
        handle.unsubscribe();
      };
    }
  );
  return poolReady;
}
