import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  ClearPuzzleRecommendation,
  ReclaimPuzzlePlay,
  RecommendPuzzleMove,
  StartPuzzlePlay,
} from '@libs/game-puzzle-shared-ts/play-messages';
import { PuzzleResultAttr } from '@libs/game-puzzle-shared-ts/play-result';
import {
  decidePuzzleSessionStart,
  shouldReclaimPuzzleHost,
} from '@libs/game-puzzle-shared-ts/session-start-policy';
import { useSpacePresence } from '@libs/spaces-client-ts/room-use-space-presence';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { registerFeedbackContext } from '@pkgs/feedback-shared-ts/context';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';
import type { PuzzleAttempt, PuzzleCoachLine } from './puzzle-client';
import { usePuzzleGame } from './puzzle-game-context';
import {
  usePuzzleAllInteractions,
  usePuzzleEntityAndInteractions,
} from './puzzle-play-queries';
import { usePuzzleAutoAdvance } from './use-puzzle-auto-advance';
import { usePuzzleClock } from './use-puzzle-clock';
import { usePuzzleCompletion } from './use-puzzle-completion';
import { usePuzzleInteractionRecorder } from './use-puzzle-interaction-recorder';
import { usePuzzlePlayerControls } from './use-puzzle-player-controls';
import { usePuzzleCoach } from './use-puzzle-player-presentation';
import { usePuzzlePlayerVisual } from './use-puzzle-player-visual';
import { usePuzzleRecommendations } from './use-puzzle-recommendations';
import { usePuzzleSolver } from './use-puzzle-solver';
import { useIsPuzzleDriver, usePuzzleSpaceRole } from './use-puzzle-space-role';

function useReclaimStalePuzzleHost(canDrive: Accessor<boolean>): void {
  const memberId = useMyId();
  const dispatch = useSpaceRoomDispatch();
  const roomStatus = useSpaceRoomSelector(PuzzlePlayAttr.status.from);
  const hostIdentity = useSpaceRoomSelector(PuzzlePlayAttr.hostIdentity.from);
  const roomSynced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const { peersByMemberId } = useSpacePresence();
  createEffect(
    () =>
      shouldReclaimPuzzleHost({
        canDrive: canDrive(),
        memberId: memberId(),
        roomStatus: roomStatus(),
        hostIdentity: hostIdentity(),
        roomSynced: roomSynced(),
        hostPresent:
          hostIdentity() !== null &&
          peersByMemberId().has(present(hostIdentity(), 'hostIdentity()')),
      }),
    (reclaim) => {
      if (reclaim) untrack(() => dispatch(ReclaimPuzzlePlay({})));
    }
  );
}

function usePuzzleHostIdentityMatch(): Accessor<boolean> {
  const myId = useMyId();
  const hostIdentity = useSpaceRoomSelector(PuzzlePlayAttr.hostIdentity.from);
  return createMemo(() => {
    const host = hostIdentity();
    return host !== null && host === myId();
  });
}

function useStartPuzzleSessionOnMount(args: {
  canDrive: Accessor<boolean>;
  puzzleId: Accessor<string>;
  fen: Accessor<string>;
  movesStr: Accessor<string>;
  playGeneration: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
}): void {
  const dispatch = useSpaceRoomDispatch();
  const roomStatus = useSpaceRoomSelector(PuzzlePlayAttr.status.from);
  const roomPuzzleId = useSpaceRoomSelector(PuzzlePlayAttr.puzzleId.from);
  const myId = useMyId();
  const lastStartedNonceRef: { current: number } = { current: 0 };
  createEffect(
    () => ({
      canDrive: args.canDrive(),
      identityReady: myId().length > 0,
      startNonce: args.startNonce(),
      playGeneration: args.playGeneration(),
      readyGeneration: args.readyGeneration(),
      roomStatus: roomStatus(),
      roomPuzzleId: roomPuzzleId(),
      fen: args.fen(),
      moves: args.movesStr(),
    }),
    (facts) => {
      const decision = decidePuzzleSessionStart({
        ...facts,
        lastStartedNonce: lastStartedNonceRef.current,
      });
      if (decision.kind === 'skip') return;
      lastStartedNonceRef.current = facts.startNonce;
      if (decision.kind === 'start')
        untrack(() =>
          dispatch(
            StartPuzzlePlay({
              puzzleId: args.puzzleId(),
              fen: facts.fen,
              moves: facts.moves,
            })
          )
        );
    }
  );
}

function usePuzzleRecommendDispatch(position: Accessor<string | null>): {
  recommendBump: Accessor<number>;
  onRecommendAction: (action: string) => void;
  onClearMyRecommendation: () => void;
} {
  const dispatch = useSpaceRoomDispatch();
  const { game } = usePuzzleGame();
  const [recommendBump, setRecommendBump] = createSignal(0);
  return {
    recommendBump,
    onRecommendAction: (action: string): void => {
      const at = position();
      const marks = at === null ? null : game.puzzles.marks(at, action);
      if (marks === null) return;
      const from = marks.from ?? marks.to;
      if (!game.puzzles.isCell(from) || !game.puzzles.isCell(marks.to)) return;
      dispatch(RecommendPuzzleMove({ from, to: marks.to }));
      setRecommendBump((n) => n + 1);
    },
    onClearMyRecommendation: (): void => {
      dispatch(ClearPuzzleRecommendation({}));
    },
  };
}

function usePuzzleEntity(puzzleId: Accessor<string>) {
  const canDrive = useIsPuzzleDriver();
  const entity = usePuzzleEntityAndInteractions(puzzleId);
  return {
    canDrive,
    fen: createMemo(() => entity.fen),
    movesStr: createMemo(() => entity.movesStr),
    rating: createMemo(() => entity.rating),
    ratingDeviation: createMemo(() => entity.ratingDeviation),
    themes: createMemo(() => entity.themes),
    interactions: createMemo(() => entity.interactions),
    interactionsReady: createMemo(
      () => entity.interactionsReady && !entity.isLoading
    ),
    allInteractionsRead: usePuzzleAllInteractions(),
    startedAtMs: useSpaceRoomSelector(PuzzlePlayAttr.startedAtMs.from),
    endedAtMs: useSpaceRoomSelector(PuzzlePlayAttr.endedAtMs.from),
    hostIdentity: useSpaceRoomSelector(PuzzlePlayAttr.hostIdentity.from),
  };
}

type PuzzleEntity = ReturnType<typeof usePuzzleEntity>;

function usePuzzleSolving(args: {
  puzzleId: Accessor<string>;
  entity: PuzzleEntity;
  isPuzzleHost: Accessor<boolean>;
}) {
  const solver = usePuzzleSolver({ puzzleId: args.puzzleId });
  const recorder = usePuzzleInteractionRecorder({
    puzzleId: args.puzzleId,
    puzzleRating: args.entity.rating,
    puzzleRatingDeviation: args.entity.ratingDeviation,
    status: solver.status,
    solveIdx: solver.solveIdx,
    interactions: args.entity.interactions,
    interactionsReady: args.entity.interactionsReady,
    canRecord: args.isPuzzleHost,
    attemptKey: useSpaceRoomSelector(PuzzleResultAttr.attempt.from),
  });
  return { solver, recorder };
}

function usePuzzlePlayerModel(args: {
  puzzleId: Accessor<string>;
  playGeneration: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
}) {
  const entity = usePuzzleEntity(args.puzzleId);
  const { canDrive, fen, movesStr, startedAtMs, endedAtMs } = entity;
  useReclaimStalePuzzleHost(canDrive);
  useStartPuzzleSessionOnMount({
    canDrive,
    puzzleId: args.puzzleId,
    fen,
    movesStr,
    playGeneration: args.playGeneration,
    readyGeneration: args.readyGeneration,
    startNonce: args.startNonce,
  });
  const isPuzzleHost = usePuzzleHostIdentityMatch();
  const { solver, recorder } = usePuzzleSolving({
    puzzleId: args.puzzleId,
    entity,
    isPuzzleHost,
  });

  return {
    puzzleId: args.puzzleId,
    rating: entity.rating,
    ratingDeviation: entity.ratingDeviation,
    themes: entity.themes,
    interactions: entity.interactions,
    allInteractions: entity.allInteractionsRead.rows,
    allInteractionsLoading: entity.allInteractionsRead.isLoading,
    movesStr,
    initialPosition: fen,
    displayPosition: solver.displayPosition,
    boardPosition: solver.boardPosition,
    layoutKey: solver.layoutKey,
    status: solver.status,
    orientation: solver.orientation,
    onMoveRaw: solver.onMove,
    solveIdx: solver.solveIdx,
    furthestSolveIdx: solver.furthestSolveIdx,
    totalTokens: solver.totalTokens,
    wrongAction: solver.wrongAction,
    wrongMark: solver.wrongMark,
    hintFrom: solver.hintFrom,
    hintTo: solver.hintTo,
    nextAction: solver.nextAction,
    solutionRevealed: solver.solutionRevealed,
    opponentAnimating: solver.opponentAnimating,
    appendUsedHint: recorder.appendUsedHint,
    setLastAction: recorder.setLastAction,
    startedAtMs,
    endedAtMs,
    hostIdentity: entity.hostIdentity,
    canDrive,
    isPuzzleHost,
  };
}

function usePuzzleInteractionUi(args: {
  puzzleId: Accessor<string>;
  onRequestNext: () => void;
  m: ReturnType<typeof usePuzzlePlayerModel>;
}) {
  const completion = usePuzzleCompletion({
    puzzleId: args.m.puzzleId,
    interactions: args.m.interactions,
    allInteractions: args.m.allInteractions,
    loading: args.m.allInteractionsLoading,
    status: args.m.status,
  });
  const controls = usePuzzlePlayerControls({
    puzzleId: args.m.puzzleId,
    moves: args.m.movesStr,
    solveIdx: args.m.solveIdx,
    furthestSolveIdx: args.m.furthestSolveIdx,
    status: args.m.status,
    hintFrom: args.m.hintFrom,
    solutionRevealed: args.m.solutionRevealed,
    onMoveRaw: args.m.onMoveRaw,
    setLastAction: args.m.setLastAction,
    appendUsedHint: args.m.appendUsedHint,
    onRequestNext: args.onRequestNext,
  });
  usePuzzleAutoAdvance({
    status: args.m.status,
    canDrive: args.m.isPuzzleHost,
    onNext: controls.onNext,
  });
  const visual = usePuzzlePlayerVisual({
    status: args.m.status,
    wrongMark: args.m.wrongMark,
    hintFrom: args.m.hintFrom,
    hintTo: args.m.hintTo,
    hintStage: controls.hintStage,
    atFrontier: controls.atFrontier,
  });
  return { completion, controls, visual };
}

function usePuzzleSidePanels(m: ReturnType<typeof usePuzzlePlayerModel>) {
  const myId = useMyId();
  const recommendations = usePuzzleRecommendations({
    excludeMemberId: () => (m.isPuzzleHost() ? null : myId()),
  });
  const clock = usePuzzleClock({
    puzzleId: m.puzzleId,
    status: m.status,
    startedAtMs: m.startedAtMs,
    endedAtMs: m.endedAtMs,
  });
  const recommend = usePuzzleRecommendDispatch(m.displayPosition);
  const recommendationProbe = createMemo(() =>
    recommendations
      .entries()
      .map((entry) => `${entry.by}:${entry.from}-${entry.to}`)
      .join(',')
  );
  return {
    recommendations,
    clock,
    recommend,
    spaceRole: usePuzzleSpaceRole(),
    recommendationProbe,
  };
}

function usePuzzlePlayerUi(args: {
  puzzleId: Accessor<string>;
  onRequestNext: () => void;
  m: ReturnType<typeof usePuzzlePlayerModel>;
}) {
  const { completion, controls, visual } = usePuzzleInteractionUi(args);
  const panels = usePuzzleSidePanels(args.m);
  return frozenPlayerModel({
    m: args.m,
    controls,
    visual,
    completion,
    ...panels,
    puzzleId: args.m.puzzleId,
  });
}

function frozenPlayerModel(args: {
  m: ReturnType<typeof usePuzzlePlayerModel>;
  controls: ReturnType<typeof usePuzzlePlayerControls>;
  visual: ReturnType<typeof usePuzzlePlayerVisual>;
  completion: ReturnType<typeof usePuzzleCompletion>;
  recommendations: ReturnType<typeof usePuzzleRecommendations>;
  clock: ReturnType<typeof usePuzzleClock>;
  recommend: ReturnType<typeof usePuzzleRecommendDispatch>;
  spaceRole: ReturnType<typeof usePuzzleSpaceRole>;
  recommendationProbe: Accessor<string>;
  puzzleId: Accessor<string>;
}) {
  const { m, controls, visual, completion, recommendations, clock, recommend } =
    args;
  return {
    completion,
    puzzleId: m.puzzleId,
    rating: m.rating,
    themes: m.themes,
    backToRoot: controls.backToRoot,
    statusKind: visual.statusKind,
    displayPosition: m.displayPosition,
    boardPosition: m.boardPosition,
    layoutKey: m.layoutKey,
    orientation: m.orientation,
    status: m.status,
    atFrontier: controls.atFrontier,
    opponentAnimating: m.opponentAnimating,
    hintStage: controls.hintStage,
    canGoForward: controls.canGoForward,
    onMove: controls.onMove,
    marks: visual.marks,
    onHint: controls.onHint,
    onSolution: controls.onSolution,
    onRetry: controls.onRetry,
    onSkip: controls.onSkip,
    onNext: controls.onNext,
    hintFrom: m.hintFrom,
    hintTo: m.hintTo,
    nextAction: m.nextAction,
    wrongAction: m.wrongAction,
    solveIdx: m.solveIdx,
    movesStr: m.movesStr,
    hostIdentity: m.hostIdentity,
    isSpectator: createMemo(
      () => m.status() !== 'loading' && m.isPuzzleHost() === false
    ),
    clockElapsedMs: clock.elapsedMs,
    clockRunning: clock.running,
    recommendationEntries: recommendations.entries,
    suggestions: recommendations.suggestions,
    recommendationColorFor: recommendations.colorFor,
    onRecommendAction: recommend.onRecommendAction,
    onClearMyRecommendation: recommend.onClearMyRecommendation,
    recommendBump: recommend.recommendBump,
    spaceRole: args.spaceRole,
    recommendationProbe: args.recommendationProbe,
  };
}

export type PuzzlePlayerUiModel = ReturnType<typeof frozenPlayerModel>;

export type PuzzlePlayerChromeModel = PuzzlePlayerUiModel & {
  readonly attempt: PuzzleAttempt;
  readonly coach: Accessor<PuzzleCoachLine | null>;
};

function usePuzzleAttempt(p: PuzzlePlayerUiModel): PuzzleAttempt {
  return {
    puzzleId: p.puzzleId,
    status: p.status,
    line: p.movesStr,
    solveIdx: p.solveIdx,
    layoutKey: p.layoutKey,
    position: p.displayPosition,
    solverSide: p.orientation,
    hintStage: p.hintStage,
    hintFrom: p.hintFrom,
    hintTo: p.hintTo,
    nextAction: p.nextAction,
    wrongAction: p.wrongAction,
    interactive: createMemo(
      () =>
        !p.isSpectator() &&
        p.status() === 'solving' &&
        p.atFrontier() &&
        !p.opponentAnimating()
    ),
    opponentReplying: p.opponentAnimating,
    viewingHistory: () => !p.atFrontier(),
    spectating: p.isSpectator,
    spaceRole: p.spaceRole,
    statusKind: p.statusKind,
    clockElapsedMs: p.clockElapsedMs,
    rating: p.rating,
    themes: p.themes,
    suggestionsProbe: p.recommendationProbe,
    completion: p.completion,
  };
}

export function usePuzzlePlayerState(args: {
  puzzleId: Accessor<string>;
  playGeneration: Accessor<number>;
  readyGeneration: Accessor<number>;
  startNonce: Accessor<number>;
  onRequestNext: () => void;
}): PuzzlePlayerChromeModel {
  const m = usePuzzlePlayerModel({
    puzzleId: args.puzzleId,
    playGeneration: args.playGeneration,
    readyGeneration: args.readyGeneration,
    startNonce: args.startNonce,
  });
  const ui = usePuzzlePlayerUi({
    puzzleId: args.puzzleId,
    onRequestNext: args.onRequestNext,
    m,
  });
  onCleanup(
    registerFeedbackContext({
      name: 'chess-puzzle',
      collect: () => ({
        puzzleId: m.puzzleId(),
        solutionMoves: m.movesStr(),
        initialPosition: m.initialPosition(),
        displayPosition: m.displayPosition(),
        orientation: m.orientation(),
        status: m.status(),
        solveIndex: m.solveIdx(),
        furthestSolveIndex: m.furthestSolveIdx(),
        hintStage: ui.hintStage(),
        playGeneration: args.playGeneration(),
        readyGeneration: args.readyGeneration(),
      }),
    })
  );
  const attempt = usePuzzleAttempt(ui);
  return { ...ui, attempt, coach: usePuzzleCoach(attempt) };
}
