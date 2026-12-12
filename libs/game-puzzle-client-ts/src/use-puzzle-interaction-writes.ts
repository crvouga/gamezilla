import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type {
  PuzzleInteractionKind,
  PuzzleOutcomeKind,
} from '@libs/game-puzzle-shared-ts/interaction-entities';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { Accessor } from 'solid-js';
import { PuzzleInteractionDb } from './puzzle-interaction-db';
import type { AcceptedMove } from './recover-puzzle-moves';

type AppendExtra = {
  uci?: string | null;
  correct?: boolean | null;
  solveIdx?: number;
};

type PuzzleWriteArgs = {
  puzzleId: Accessor<string>;
  puzzleRating: Accessor<number>;
  puzzleRatingDeviation: Accessor<number>;
  solveIdx: Accessor<number>;
  attemptKey: Accessor<string | null>;
  missingMoves?: Accessor<readonly AcceptedMove[]>;
};

export function usePuzzleInteractionWrites(args: PuzzleWriteArgs): {
  appendInteraction: (
    kind: PuzzleInteractionKind,
    extra?: AppendExtra
  ) => Promise<void>;
  finalizePlay: (
    terminalKind: PuzzleOutcomeKind,
    scorePermille: 0 | 500 | 1000
  ) => Promise<void>;
} {
  const myId = useMyId();
  const interactionDb = new PuzzleInteractionDb(
    useMutationClient(),
    useCreateId()
  );

  const appendInteraction = async (
    kind: PuzzleInteractionKind,
    extra?: AppendExtra
  ): Promise<void> => {
    if (myId().length === 0) return;
    await interactionDb.appendRow(
      {
        ownerId: myId(),
        puzzleId: args.puzzleId(),
        puzzleRating: args.puzzleRating(),
        kind,
        solveIdx: extra?.solveIdx ?? args.solveIdx(),
        uci: extra?.uci ?? null,
        correct: extra?.correct ?? null,
      },
      args.attemptKey()
    );
  };

  const finalizePlay = async (
    terminalKind: PuzzleOutcomeKind,
    scorePermille: 0 | 500 | 1000
  ): Promise<void> => {
    if (myId().length === 0) return;
    const attemptKey = args.attemptKey();
    if (attemptKey === null) return;
    await interactionDb.finalizeRatedAttempt({
      attemptKey,
      ownerId: myId(),
      puzzleId: args.puzzleId(),
      puzzleRating: args.puzzleRating(),
      puzzleRatingDeviation: args.puzzleRatingDeviation(),
      solveIdx: args.solveIdx(),
      missingMoves:
        terminalKind === 'solved' ? (args.missingMoves?.() ?? []) : [],
      terminalKind,
      scorePermille,
    });
  };

  return { appendInteraction, finalizePlay };
}
