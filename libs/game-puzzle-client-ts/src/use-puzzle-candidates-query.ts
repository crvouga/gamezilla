import type { PuzzleFeedHistoryFilter } from '@libs/game-puzzle-shared-ts/feed-config';
import type {
  PuzzleCandidateRow,
  PuzzleExhaustedCandidateRow,
} from '@libs/game-puzzle-shared-ts/next-puzzle-selection';
import {
  buildExhaustedPuzzleCandidatesSql,
  buildPuzzleCandidatesSql,
} from '@libs/game-puzzle-shared-ts/next-puzzle-selection';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import type { Accessor } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';

export type PuzzleCandidatesQueryArgs = {
  readonly rating: Accessor<number>;
  readonly ownerId: Accessor<string>;
  readonly currentPuzzleId: Accessor<string | null>;
  readonly historyFilter: Accessor<PuzzleFeedHistoryFilter>;
  readonly themes: Accessor<readonly string[]>;
  readonly halfWindow: Accessor<number | null>;
  readonly pickOffset?: Accessor<number>;
};

export function usePuzzleCandidatesQuery(args: PuzzleCandidatesQueryArgs): {
  readonly rows: Accessor<readonly PuzzleCandidateRow[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const { namespace } = usePuzzleGame();
  const query = createQuery(() =>
    buildPuzzleCandidatesSql({
      namespace,
      rating: args.rating(),
      halfWindow: args.halfWindow(),
      ownerId: args.ownerId(),
      historyFilter: args.historyFilter(),
      themes: args.themes(),
      currentPuzzleId: args.currentPuzzleId(),
      pickOffset: args.pickOffset?.() ?? 0,
    })
  );
  return {
    rows: query.rows,
    isLoading: query.isLoading,
  };
}

export function useExhaustedPuzzleCandidatesQuery(args: {
  readonly ownerId: Accessor<string>;
  readonly themes: Accessor<readonly string[]>;
  readonly currentPuzzleId: Accessor<string | null>;
  readonly enabled: Accessor<boolean>;
}): {
  readonly rows: Accessor<readonly PuzzleExhaustedCandidateRow[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const { namespace } = usePuzzleGame();
  const query = createQuery(() =>
    buildExhaustedPuzzleCandidatesSql({
      namespace,
      ownerId: args.enabled() ? args.ownerId() : '',
      themes: args.themes(),
      currentPuzzleId: args.currentPuzzleId(),
    })
  );
  return {
    rows: () => (args.enabled() ? query.rows() : []),
    isLoading: query.isLoading,
  };
}
