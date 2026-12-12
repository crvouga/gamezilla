import {
  PuzzleReviewAttr,
  SeekPuzzleReview,
  SelectReviewPuzzle,
} from '@libs/game-puzzle-shared-ts/puzzle-review-selection';
import { setupPuzzle } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import { lineActions } from '@libs/game-puzzle-shared-ts/step';
import {
  DefineBackButton,
  DefineSpaceTitle,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';
import { useReviewPuzzleEntity } from './puzzle-play-queries';
import { PuzzleReviewBoard } from './puzzle-review-board';
import {
  PuzzleReviewScreenView,
  type PuzzleReviewStatus,
} from './puzzle-review-screen-view';
import { PUZZLE_SCREEN } from './puzzle-screens';
import { usePuzzleHistory } from './use-puzzle-history';
import type { PuzzleReviewCursor } from './use-puzzle-review-board';
import { useCanLeadSpacePuzzle } from './use-puzzle-space-role';

type PuzzleReviewBodyProps = {
  puzzleId: string;
  cursor: PuzzleReviewCursor;
  /** The host already scrolls and pads the page (the personal stats route). */
  nested?: boolean;
  onBackToLog: () => void;
};
function useReviewedExercise(props: PuzzleReviewBodyProps) {
  const { client, game } = usePuzzleGame();
  const [studying, setStudying] = createSignal(false);
  const entity = useReviewPuzzleEntity(() => props.puzzleId);
  const history = usePuzzleHistory();
  const entry = createMemo(
    () => history.gameLog().find((e) => e.puzzleId === props.puzzleId) ?? null
  );
  const hasPuzzle = () => entity.fen.length > 0 && entity.movesStr.length > 0;
  const status = (): PuzzleReviewStatus => {
    if (entity.isLoading || history.loading()) return 'loading';
    return hasPuzzle() ? 'ready' : 'unavailable';
  };
  const exercise = createMemo(() => {
    if (!client.Study || status() !== 'ready') return undefined;
    const line = lineActions(entity.movesStr);
    const start = setupPuzzle(game, entity.fen, line);
    if (start.kind !== 'ready' || line.length <= start.solveIdx)
      return undefined;
    return {
      position: start.displayPosition,
      actions: line.slice(start.solveIdx),
      title: t`Puzzle replay`,
      explanation: t`You found the continuation. Try another defense on the analysis board.`,
    };
  });
  return { studying, setStudying, client, exercise, entry, status, entity };
}
export function PuzzleReviewBody(props: PuzzleReviewBodyProps): JSX.Element {
  const { studying, setStudying, client, exercise, entry, status, entity } =
    useReviewedExercise(props);
  return (
    <Show
      when={studying() && exercise() && client.Study}
      keyed
      fallback={
        <PuzzleReviewScreenView
          status={status()}
          outcome={entry()?.outcome ?? null}
          puzzleRating={entity.rating}
          nested={props.nested}
          onBackToLog={props.onBackToLog}
          board={
            <>
              <Show when={exercise()}>
                <Button
                  title={t`Practice again`}
                  onClick={() => setStudying(true)}
                  size="sm"
                  variant="outline"
                />
              </Show>
              <PuzzleReviewBoard
                fen={entity.fen}
                moves={entity.movesStr}
                cursor={props.cursor}
              />
            </>
          }
        />
      }
    >
      {(Study) => (
        <Show when={exercise()} keyed>
          {(line) => (
            <Study exercises={[line]} onExit={() => setStudying(false)} />
          )}
        </Show>
      )}
    </Show>
  );
}

export function PuzzleReviewScreen(): JSX.Element {
  const dispatch = useSpaceRoomDispatch();
  const gameScreen = useGameScreen();
  const leads = useCanLeadSpacePuzzle();
  const puzzleId = useSpaceRoomSelector(
    PuzzleReviewAttr.selectedReviewPuzzleId.from
  );
  const cursor: PuzzleReviewCursor = {
    solveIdx: useSpaceRoomSelector(
      PuzzleReviewAttr.selectedReviewSolveIdx.from
    ),
    seek: (solveIdx) => {
      if (leads()) dispatch(SeekPuzzleReview({ solveIdx }));
    },
  };

  const backToStats = (): void => {
    if (leads()) dispatch(SelectReviewPuzzle({ puzzleId: null, solveIdx: 0 }));
    gameScreen.show(PUZZLE_SCREEN.stats);
  };

  return (
    <StackVertical grow self="stretch" overflow="hidden">
      <DefineBackButton onPress={backToStats} label={t`Puzzle stats`} />
      <DefineSpaceTitle title={t`Puzzle review`} />
      <Show
        when={puzzleId()}
        keyed
        fallback={
          <PuzzleReviewScreenView
            status="unselected"
            puzzleRating={0}
            onBackToLog={backToStats}
          />
        }
      >
        {(id) => (
          <PuzzleReviewBody
            puzzleId={id}
            cursor={cursor}
            onBackToLog={backToStats}
          />
        )}
      </Show>
    </StackVertical>
  );
}
