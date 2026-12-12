import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import { PuzzleResultAttr } from '@libs/game-puzzle-shared-ts/play-result';
import { puzzleNamespaceOf } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { usePuzzleGame } from './puzzle-game-context';
import { usePuzzleEntity, usePuzzleInteractions } from './puzzle-play-queries';
import { missingPuzzleMoves } from './recover-puzzle-moves';
import { usePuzzleInteractionWrites } from './use-puzzle-interaction-writes';
import { usePuzzleResultRecorder } from './use-puzzle-result-recorder';

export function ReconcilePuzzleResult(): null {
  const myId = useMyId();
  const { namespace, game } = usePuzzleGame();
  const layout = puzzleLineLayout(game.puzzles);
  const line = useSpaceRoomSelector(PuzzlePlayAttr.line.from);
  const furthest = useSpaceRoomSelector(PuzzlePlayAttr.furthestSolveIdx.from);
  const log = useLogger('chess-puzzle-result');
  const puzzleId = useSpaceRoomSelector(
    (state) => PuzzlePlayAttr.puzzleId.from(state) ?? ''
  );
  const result = useSpaceRoomSelector((state) => ({
    owner: PuzzleResultAttr.owner.from(state),
    attempt: PuzzleResultAttr.attempt.from(state),
    outcome: PuzzleResultAttr.outcome.from(state),
    score: PuzzleResultAttr.score.from(state),
  }));
  const solveIdx = useSpaceRoomSelector(PuzzlePlayAttr.solveIdx.from);
  const entity = usePuzzleEntity(puzzleId);
  const interactions = usePuzzleInteractions(puzzleId);
  const writes = usePuzzleInteractionWrites({
    puzzleId,
    puzzleRating: () => entity.rating,
    puzzleRatingDeviation: () => entity.ratingDeviation,
    solveIdx,
    attemptKey: () => result().attempt,
    missingMoves: () =>
      missingPuzzleMoves({
        puzzleId: puzzleId(),
        interactions: interactions.rows(),
        line: line(),
        furthest: furthest(),
        layout,
      }),
  });
  usePuzzleResultRecorder({
    myId,
    recorder: {
      puzzleId,
      interactionsReady: () => interactions.ready() && entity.fen.length > 0,
      canRecord: () =>
        result().owner === myId() &&
        puzzleNamespaceOf(puzzleId()) === namespace,
      result,
    },
    finalize: writes.finalizePlay,
    reportFailure: (error: unknown) =>
      log.error('puzzle result write failed', { puzzleId: puzzleId(), error: String(error) }),
  });
  return null;
}
