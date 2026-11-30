import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { puzzleNamespaceCondition } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { puzzleStores } from '@libs/game-puzzle-shared-ts/puzzle-tables';
import type {
  PuzzleRatingEvent,
  PuzzleRatingEventSqlRow,
} from '@libs/game-puzzle-shared-ts/rating-event';
import { ratingEventFromSql } from '@libs/game-puzzle-shared-ts/rating-event';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';

const RATING_EVENT_LIMIT = 5000;

export function usePuzzleRatingEvents(): Accessor<
  readonly PuzzleRatingEvent[]
> {
  const myId = useMyId();
  const { namespace } = usePuzzleGame();
  const { rows } = createQuery(
    () => sql<PuzzleRatingEventSqlRow>`
      SELECT
        puzzle_id,
        puzzle_rating,
        outcome,
        score_permille,
        rating_before,
        rating_after,
        rating_deviation_before,
        rating_deviation_after,
        at
      FROM ${raw(puzzleStores.ratingEvents)}
      WHERE owner_id = ${myId()}
        AND deleted_at IS NULL
        AND ${puzzleNamespaceCondition(namespace, 'puzzle_id')}
      ORDER BY at ASC
      LIMIT ${RATING_EVENT_LIMIT}
    `
  );
  return createMemo(() => rows().map(ratingEventFromSql));
}

export function useIsPuzzleAlreadyRated(
  puzzleId: Accessor<string>
): Accessor<boolean> {
  const events = usePuzzleRatingEvents();
  return createMemo(() =>
    events().some((event) => event.puzzleId === puzzleId())
  );
}
