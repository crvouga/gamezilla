import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { PuzzleFeedHistoryFilter } from '@libs/game-puzzle-shared-ts/feed-config';
import type { PuzzlePickSource } from '@libs/game-puzzle-shared-ts/next-puzzle-selection';
import {
  buildPuzzleBandCountSql,
  computeNextPuzzleLoading,
  PUZZLE_NEXT_MAX_BAND,
  pickNextPuzzle,
  puzzleSelectionHalfWindow,
  resolvePuzzlePickOffset,
} from '@libs/game-puzzle-shared-ts/next-puzzle-selection';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';
import { useEffectivePuzzleRating } from './use-effective-puzzle-rating';
import {
  useExhaustedPuzzleCandidatesQuery,
  usePuzzleCandidatesQuery,
} from './use-puzzle-candidates-query';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';
import { usePuzzleProfileRatings } from './use-puzzle-profile-ratings';

function usePuzzleCandidateQueries(args: {
  rating: Accessor<number>;
  myId: Accessor<string>;
  currentPuzzleId: Accessor<string | null>;
  pickOffset: Accessor<number>;
  historyFilter: Accessor<PuzzleFeedHistoryFilter>;
  themes: Accessor<readonly string[]>;
  halfWindow: Accessor<number>;
}) {
  const banded = usePuzzleCandidatesQuery({
    rating: args.rating,
    ownerId: args.myId,
    currentPuzzleId: args.currentPuzzleId,
    historyFilter: args.historyFilter,
    themes: args.themes,
    halfWindow: args.halfWindow,
    pickOffset: args.pickOffset,
  });
  const fallback = usePuzzleCandidatesQuery({
    rating: args.rating,
    ownerId: args.myId,
    currentPuzzleId: args.currentPuzzleId,
    historyFilter: args.historyFilter,
    themes: args.themes,
    halfWindow: () => null,
    pickOffset: args.pickOffset,
  });
  const exhausted = useExhaustedPuzzleCandidatesQuery({
    ownerId: args.myId,
    themes: args.themes,
    currentPuzzleId: args.currentPuzzleId,
    enabled: () =>
      args.historyFilter() === 'neverSeen' && args.themes().length === 0,
  });
  return { banded, fallback, exhausted };
}

function useLocalPuzzleTotal(rating: Accessor<number>): {
  readonly total: Accessor<number>;
  readonly isLoading: Accessor<boolean>;
} {
  const { namespace } = usePuzzleGame();
  const { rows, isLoading } = createQuery(() =>
    buildPuzzleBandCountSql({
      namespace,
      rating: rating(),
      halfWindow: PUZZLE_NEXT_MAX_BAND,
    })
  );
  return {
    total: createMemo(() => Number(rows()[0]?.value ?? 0)),
    isLoading,
  };
}

function usePickOffset(args: {
  readonly seed: Accessor<string>;
  readonly rating: Accessor<number>;
}) {
  const { total: localPuzzleTotal, isLoading: totalLoading } =
    useLocalPuzzleTotal(args.rating);
  const pickOffset = createMemo(() =>
    resolvePuzzlePickOffset(args.seed(), localPuzzleTotal())
  );
  return { pickOffset, localPuzzleTotal, totalLoading };
}

type CandidateQueries = ReturnType<typeof usePuzzleCandidateQueries>;

function useNextPick(args: {
  readonly seed: Accessor<string>;
  readonly rating: Accessor<number>;
  readonly queries: CandidateQueries;
}) {
  const { banded, fallback, exhausted } = args.queries;
  return createMemo(() =>
    pickNextPuzzle({
      banded: { rows: banded.rows(), isLoading: banded.isLoading() },
      fallback: { rows: fallback.rows(), isLoading: fallback.isLoading() },
      exhausted: exhausted.rows(),
      rating: args.rating(),
      seed: args.seed(),
    })
  );
}

function useNextPuzzleLoading(args: {
  readonly waiting: () => boolean;
  readonly queries: CandidateQueries;
  readonly myId: Accessor<string>;
  readonly puzzleId: Accessor<string | null>;
  readonly localPuzzleTotal: Accessor<number>;
  readonly poolReady: Accessor<boolean>;
  readonly online: () => boolean;
}): Accessor<boolean> {
  const { banded, fallback, exhausted } = args.queries;
  return createMemo(
    () =>
      args.waiting() ||
      computeNextPuzzleLoading({
        myId: args.myId(),
        banded: { rows: banded.rows(), isLoading: banded.isLoading() },
        fallback: { rows: fallback.rows(), isLoading: fallback.isLoading() },
        exhausted: {
          rows: exhausted.rows(),
          isLoading: exhausted.isLoading(),
        },
        puzzleId: args.puzzleId(),
        localPuzzleTotal: args.localPuzzleTotal(),
        poolReady: args.poolReady(),
        online: args.online(),
      })
  );
}

export function useNextPuzzleId(args: {
  currentPuzzleId: Accessor<string | null>;
  seed: Accessor<string>;
  poolReady: Accessor<boolean>;
}): {
  puzzleId: Accessor<string | null>;
  rating: Accessor<number>;
  halfWindow: Accessor<number>;
  source: Accessor<PuzzlePickSource | null>;
  loading: Accessor<boolean>;
  bandedCount: Accessor<number>;
  fallbackCount: Accessor<number>;
  localPuzzleTotal: Accessor<number>;
} {
  const myId = useMyId();
  const { status } = useSyncEngine();
  const [config] = usePuzzleFeedConfig();
  const { rating, isLoading: ratingLoading } = useEffectivePuzzleRating();
  const { profileRd, isLoading: profileLoading } =
    usePuzzleProfileRatings(myId);
  const halfWindow = createMemo(() => puzzleSelectionHalfWindow(profileRd()));
  const { pickOffset, localPuzzleTotal, totalLoading } = usePickOffset({
    seed: args.seed,
    rating,
  });
  const { banded, fallback, exhausted } = usePuzzleCandidateQueries({
    rating,
    myId,
    currentPuzzleId: args.currentPuzzleId,
    pickOffset,
    historyFilter: () => config().historyFilter,
    themes: () => config().themes,
    halfWindow,
  });
  const pick = useNextPick({
    seed: args.seed,
    rating,
    queries: { banded, fallback, exhausted },
  });
  const puzzleId = createMemo(() => pick().puzzleId);
  const loading = useNextPuzzleLoading({
    waiting: () => ratingLoading() || profileLoading() || totalLoading(),
    queries: { banded, fallback, exhausted },
    myId,
    puzzleId,
    localPuzzleTotal,
    poolReady: args.poolReady,
    online: () => status().online,
  });

  return {
    puzzleId,
    rating,
    halfWindow,
    source: createMemo(() => pick().source),
    loading,
    bandedCount: () => banded.rows().length,
    fallbackCount: () => fallback.rows().length,
    localPuzzleTotal,
  };
}
