import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  PUZZLE_INTERACTION_KIND,
  type PuzzleInteractionKind,
  type PuzzleInteractionRow,
} from '@libs/game-puzzle-shared-ts/interaction-entities';
import { puzzleNamespaceCondition } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import {
  type Accessor,
  createEffect,
  createMemo,
  merge,
  untrack,
} from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';

function readStringArray(raw: unknown): readonly string[] {
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string');
  }
  return [];
}

function readNullableBoolean(raw: unknown): boolean | null {
  if (raw === true || raw === false) return raw;
  if (raw === 1) return true;
  if (raw === 0) return false;
  return null;
}

type InteractionSqlRow = {
  readonly puzzle_id: string;
  readonly kind: string;
  readonly solve_idx: number;
  readonly uci: string | null;
  readonly correct: unknown;
  readonly puzzle_rating: number;
  readonly at: string;
};

function interactionKindOf(raw: string): PuzzleInteractionKind {
  const known = Object.values(PUZZLE_INTERACTION_KIND).find(
    (kind) => kind === raw
  );
  return known ?? PUZZLE_INTERACTION_KIND.started;
}

function interactionRowFromSql(row: InteractionSqlRow): PuzzleInteractionRow {
  return {
    puzzleId: row.puzzle_id,
    kind: interactionKindOf(row.kind),
    solveIdx: row.solve_idx,
    uci: row.uci,
    correct: readNullableBoolean(row.correct),
    puzzleRating: row.puzzle_rating,
    at: row.at,
  };
}

type PuzzleEntityRow = {
  readonly fen: string | null;
  readonly moves: string | null;
  readonly rating: number | null;
  readonly rating_deviation: number | null;
  readonly themes: unknown;
};

const INTERACTION_HISTORY_LIMIT = 5000;

const PUZZLE_BY_ID_QUERY_NAME = 'chessPuzzleById';

export type PuzzleEntityView = {
  fen: string;
  movesStr: string;
  rating: number;
  ratingDeviation: number;
  themes: readonly string[];
  isLoading: boolean;
};

function puzzleEntityView(
  row: Accessor<PuzzleEntityRow | null>,
  isLoading: Accessor<boolean>
): PuzzleEntityView {
  return {
    get isLoading() {
      return isLoading();
    },
    get fen() {
      return row()?.fen ?? '';
    },
    get movesStr() {
      return row()?.moves ?? '';
    },
    get rating() {
      return row()?.rating ?? 0;
    },
    get ratingDeviation() {
      return row()?.rating_deviation ?? 0;
    },
    get themes() {
      return readStringArray(row()?.themes);
    },
  };
}

function useHydratePuzzleById(
  puzzleId: Accessor<string>,
  row: Accessor<PuzzleEntityRow | null>,
  isLoading: Accessor<boolean>
): void {
  const sync = useSyncEngineInstance();
  createEffect(
    () => (isLoading() ? '' : puzzleId()),
    (id) => {
      if (id.length === 0 || untrack(row) !== null) return;
      const handle = sync.subscribeQueries([
        { name: PUZZLE_BY_ID_QUERY_NAME, params: { id } },
      ]);
      return () => handle.unsubscribe();
    }
  );
}

export function usePuzzleEntity(puzzleId: Accessor<string>): PuzzleEntityView {
  const { rows, isLoading } = createQuery(
    () => sql<PuzzleEntityRow>`
    SELECT fen, moves, rating, rating_deviation, themes
    FROM chess_puzzles
    WHERE id = ${puzzleId()}
      AND deleted_at IS NULL
  `
  );
  const row = (): PuzzleEntityRow | null => rows()[0] ?? null;
  useHydratePuzzleById(puzzleId, row, isLoading);
  return puzzleEntityView(row, isLoading);
}

export function useReviewPuzzleEntity(
  puzzleId: Accessor<string>
): PuzzleEntityView {
  const { rows, isLoading } = createQuery(
    () => sql<PuzzleEntityRow>`
    SELECT fen, moves, rating, rating_deviation, themes
    FROM chess_puzzles
    WHERE id = ${puzzleId()}
  `
  );
  const row = (): PuzzleEntityRow | null => rows()[0] ?? null;
  useHydratePuzzleById(puzzleId, row, isLoading);
  return puzzleEntityView(row, isLoading);
}

export function usePuzzleInteractions(puzzleId: Accessor<string>): {
  rows: Accessor<PuzzleInteractionRow[]>;
  ready: Accessor<boolean>;
} {
  const myId = useMyId();
  const query = () => sql<InteractionSqlRow>`
      SELECT
        puzzle_id,
        kind,
        solve_idx,
        uci,
        correct,
        puzzle_rating,
        "at"
      FROM chess_puzzle_interactions
      WHERE owner_id = ${myId()}
        AND puzzle_id = ${puzzleId()}
      ORDER BY "at" ASC, id
      LIMIT ${INTERACTION_HISTORY_LIMIT}
    `;
  const { rows, isLoading } = createQuery(query);
  return {
    rows: createMemo(() => rows().map(interactionRowFromSql)),
    ready: createMemo(() => myId().length > 0 && !isLoading()),
  };
}

export function usePuzzleAllInteractions(): {
  rows: Accessor<PuzzleInteractionRow[]>;
  isLoading: Accessor<boolean>;
} {
  const myId = useMyId();
  const { namespace } = usePuzzleGame();
  const query = () => sql<InteractionSqlRow>`
      SELECT
        puzzle_id,
        kind,
        solve_idx,
        uci,
        correct,
        puzzle_rating,
        "at"
      FROM chess_puzzle_interactions
      WHERE owner_id = ${myId()}
        AND ${puzzleNamespaceCondition(namespace, 'puzzle_id')}
      ORDER BY "at" DESC, id
      LIMIT ${INTERACTION_HISTORY_LIMIT}
    `;
  const { rows, isLoading } = createQuery(query);
  return {
    rows: createMemo(() => rows().map(interactionRowFromSql)),
    isLoading: createMemo(() => myId().length > 0 && isLoading()),
  };
}

export function usePuzzleEntityAndInteractions(puzzleId: Accessor<string>): {
  fen: string;
  movesStr: string;
  rating: number;
  ratingDeviation: number;
  themes: readonly string[];
  isLoading: boolean;
  interactions: PuzzleInteractionRow[];
  interactionsReady: boolean;
} {
  const base = usePuzzleEntity(puzzleId);
  const interactions = usePuzzleInteractions(puzzleId);
  return merge(base, {
    get interactions() {
      return interactions.rows();
    },
    get interactionsReady() {
      return interactions.ready();
    },
  });
}
