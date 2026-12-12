import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PUZZLE_PIECE_MOVE_MS } from '@libs/game-puzzle-shared-ts/opponent-stage';
import type { PuzzlePickState } from '@libs/game-puzzle-shared-ts/pick-state';
import { lineActions } from '@libs/game-puzzle-shared-ts/step';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { BoardWait } from '@pkgs/game-ui-client-ts/board-fit';
import { createSpeak } from '@pkgs/tts-root-client-ts/solid';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { dynamic, type JSX } from '@solidjs/web';
import { type Accessor, createMemo, Show } from 'solid-js';
import { PuzzleFeedRefusedChangeNotice } from './puzzle-feed-refused-change-notice';
import { usePuzzleGame } from './puzzle-game-context';
import {
  type PuzzlePlayPick,
  type PuzzlePlayStage,
  puzzlePlayStageOf,
} from './puzzle-play-places';
import {
  NO_PUZZLE_LINE,
  NO_PUZZLE_RESULT,
  PuzzlePlaceBack,
  useForgetPlayPlaceOnLeave,
  usePuzzlePlayPlaces,
} from './puzzle-play-places-wiring';
import {
  observePuzzleBoard,
  PuzzleReadinessProbe,
  type PuzzleReadinessTiming,
  timeNextPuzzle,
  usePuzzleReadinessTiming,
} from './puzzle-readiness-timing';
import { PuzzleRecommendationLegend } from './puzzle-recommendation-legend';
import { PuzzleResultAnnouncement } from './puzzle-result-announcement';
import { PuzzleStageScreenView } from './puzzle-stage-screen-view';
import { PuzzleTestLoadingStatus } from './puzzle-test-loading-status';
import { PuzzleTestProbes } from './puzzle-test-probes';
import { usePuzzleAllowance } from './use-puzzle-allowance';
import { usePuzzleLine } from './use-puzzle-line';
import { usePuzzlePlayScreenState } from './use-puzzle-play-screen-state';
import type { PuzzlePlayerChromeModel } from './use-puzzle-player-state';
import { usePuzzlePlayerState } from './use-puzzle-player-state';
import { PuzzleResultFeedback, usePuzzleResult } from './use-puzzle-result';
import { usePuzzleShare } from './use-puzzle-share';

const noop = (): void => {};

type BoardSlotProps = {
  size: number;
  p: PuzzlePlayerChromeModel;
  live: boolean;
  line: ReturnType<typeof usePuzzleLine>;
  timing: PuzzleReadinessTiming | undefined;
};
function PuzzlePlayerBoardSlot(props: BoardSlotProps): JSX.Element {
  const { client } = usePuzzleGame();
  const Board = dynamic(() => client.Board);
  const p = props.p;
  const browse = () =>
    client.directBoard && (!props.live || !p.atFrontier()) && !p.isSpectator()
      ? props.line().nav.onNavigate
      : undefined;
  observePuzzleBoard(props.timing, () => ({
    id:
      props.live &&
      props.size > 0 &&
      p.status() !== 'loading' &&
      p.boardPosition()
        ? p.puzzleId()
        : null,
    interactive: p.attempt.interactive(),
  }));
  return (
    <Show
      when={(p.boardPosition()?.length ?? 0) > 0}
      fallback={<BoardWait size={props.size} />}
    >
      <Board
        mode="play"
        onBrowse={browse()}
        testId="chess-puzzle-board"
        size={props.size}
        position={p.boardPosition() ?? ''}
        orientation={p.orientation()}
        interactive={
          props.live &&
          p.status() === 'solving' &&
          p.atFrontier() &&
          !p.opponentAnimating()
        }
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        syncKey={p.layoutKey() + p.recommendBump()}
        animated
        moveMs={PUZZLE_PIECE_MOVE_MS}
        marks={p.marks()}
        suggestions={p.suggestions()}
        lastAction={
          p.atFrontier()
            ? (lineActions(p.attempt.line())[p.attempt.solveIdx() - 1] ?? null)
            : null
        }
        onAction={(action: string) =>
          p.isSpectator() ? p.onRecommendAction(action) : p.onMove(action)
        }
      />
    </Show>
  );
}

function boardSlotFor(
  p: PuzzlePlayerChromeModel,
  timing: PuzzleReadinessTiming | undefined,
  live: () => boolean,
  line: ReturnType<typeof usePuzzleLine>
) {
  return (size: Accessor<number>): JSX.Element => (
    <PuzzlePlayerBoardSlot
      line={line}
      size={size()}
      p={p}
      timing={timing}
      live={live()}
    />
  );
}

function PuzzleCompanion(props: { p: PuzzlePlayerChromeModel }): JSX.Element {
  const { client } = usePuzzleGame();
  return (
    <>
      <PuzzleTestProbes attempt={props.p.attempt} />
      <PuzzleResultAnnouncement attempt={props.p.attempt} />
      <Show when={client.Companion} keyed>
        {(Companion) => <Companion attempt={props.p.attempt} />}
      </Show>
    </>
  );
}

function useSolverSide(p: PuzzlePlayerChromeModel): () => string | null {
  const presentation = useGamePresentation();
  return () => {
    const position = p.boardPosition();
    return position === null || position.length === 0
      ? null
      : presentation(position).sideLabel(p.orientation());
  };
}

function useCorrectSoFar(p: PuzzlePlayerChromeModel): () => boolean {
  const firstSolveIdx = puzzleLineLayout(usePuzzleGame().game.puzzles).start;
  return () => p.status() === 'solving' && p.attempt.solveIdx() > firstSolveIdx;
}

function coachOf(p: PuzzlePlayerChromeModel) {
  return {
    message: p.coach()?.text ?? '',
    mood: p.coach()?.mood,
    contextKey: p.coach()?.positionKey ?? '',
    handles: {
      observation: p.coach()?.kind ?? '',
      purpose: p.coach()?.purpose ?? '',
      puzzleId: p.coach()?.puzzleId ?? '',
    },
  };
}

function PuzzleLegend(props: {
  p: PuzzlePlayerChromeModel;
  myId: string;
}): JSX.Element {
  return (
    <PuzzleRecommendationLegend
      entries={props.p.recommendationEntries}
      colorFor={props.p.recommendationColorFor}
      myId={props.myId}
      onClearMine={props.p.onClearMyRecommendation}
    />
  );
}

function PuzzleOverlay(props: { p: PuzzlePlayerChromeModel }): JSX.Element {
  return (
    <>
      <PuzzleCompanion p={props.p} />
      <PuzzleResultFeedback model={props.p} />
    </>
  );
}

function usePlayerPlaces(
  p: PuzzlePlayerChromeModel,
  onFeedConfigApplied: () => void
) {
  const stage = createMemo<PuzzlePlayStage>(() =>
    puzzlePlayStageOf({
      pick: 'playing',
      status: p.status(),
      spectator: p.isSpectator(),
    })
  );
  const places = usePuzzlePlayPlaces({
    stage,
    leave: p.backToRoot,
    onFeedConfigApplied,
  });
  return { stage, places };
}

function PuzzlePlayerChrome(props: {
  model: PuzzlePlayerChromeModel;
  timing: PuzzleReadinessTiming | undefined;
  probe: JSX.Element;
  onFeedConfigApplied: () => void;
}): JSX.Element {
  const p = props.model;
  const puzzleGame = usePuzzleGame();
  const myId = useMyId();
  const allowance = usePuzzleAllowance();
  const line = usePuzzleLine();
  const { stage, places } = usePlayerPlaces(p, props.onFeedConfigApplied);
  const live = () => places.nav.place().screen !== 'line';
  const result = usePuzzleResult(p);
  const share = usePuzzleShare(() => (p.isSpectator() ? null : p.puzzleId()));
  const correct = useCorrectSoFar(p);
  const solverSide = useSolverSide(p);
  return (
    <>
      <PuzzlePlaceBack places={places} />
      <PuzzleStageScreenView
        stage={stage()}
        place={places.nav.place()}
        onOpen={places.nav.open}
        onBack={places.back}
        boardSizing={puzzleGame.client.boardSizing}
        statusKind={p.statusKind()}
        solverSide={solverSide()}
        correct={correct()}
        coach={coachOf(p)}
        speaker={createSpeak}
        elapsedMs={p.clockElapsedMs()}
        spectator={p.isSpectator()}
        allowanceLabel={allowance.label()}
        ratingChange={result.ratingChange()}
        legend={<PuzzleLegend p={p} myId={myId()} />}
        board={boardSlotFor(p, props.timing, live, line)}
        line={line()}
        status={p.status()}
        hintStage={p.hintStage()}
        canGoForward={p.canGoForward()}
        onHint={p.onHint}
        onSolution={p.onSolution}
        onRetry={p.onRetry}
        onSkip={p.onSkip}
        onNext={timeNextPuzzle(props.timing, p.puzzleId, p.onNext)}
        onIncludeAllPuzzles={noop}
        feed={places.feed()}
        result={result.model()}
        share={share()}
        notices={<PuzzleFeedRefusedChangeNotice />}
        probe={props.probe}
        overlay={<PuzzleOverlay p={p} />}
      />
    </>
  );
}

type PuzzlePlayerProps = {
  timing: PuzzleReadinessTiming | undefined;
  puzzleId: string;
  playGeneration: number;
  readyGeneration: number;
  startNonce: number;
  onRequestNext: () => void;
  onFeedConfigApplied: () => void;
  probe: JSX.Element;
};

function PuzzlePlayer(props: PuzzlePlayerProps): JSX.Element {
  const p = usePuzzlePlayerState({
    puzzleId: () => props.puzzleId,
    playGeneration: () => props.playGeneration,
    readyGeneration: () => props.readyGeneration,
    startNonce: () => props.startNonce,
    onRequestNext: props.onRequestNext,
  });
  return (
    <PuzzlePlayerChrome
      model={p}
      timing={props.timing}
      probe={props.probe}
      onFeedConfigApplied={props.onFeedConfigApplied}
    />
  );
}

type ShellPick = Exclude<PuzzlePlayPick, 'playing'>;

type ShellProps = {
  backToRoot: () => void;
  pick: Accessor<ShellPick>;
  onFeedConfigApplied: () => void;
  startDenial: ReturnType<typeof usePuzzlePlayScreenState>['startDenial'];
};

function useShellPlaces(props: ShellProps) {
  const stage = createMemo<PuzzlePlayStage>(() =>
    puzzlePlayStageOf({
      pick: props.pick(),
      status: 'loading',
      spectator: false,
    })
  );
  const places = usePuzzlePlayPlaces({
    stage,
    leave: props.backToRoot,
    onFeedConfigApplied: props.onFeedConfigApplied,
  });
  const denial = useDeniedView({
    get decision() {
      return props.startDenial();
    },
    testId: 'chess-puzzle-limit',
  });
  return { stage, places, denial };
}

function PuzzlePlayShell(
  props: ShellProps & {
    testLoadingStatus: JSX.Element;
    includeAllPuzzles: () => void;
  }
): JSX.Element {
  const allowance = usePuzzleAllowance();
  const { stage, places, denial } = useShellPlaces(props);
  return (
    <>
      <PuzzlePlaceBack places={places} />
      <PuzzleStageScreenView
        stage={stage()}
        place={places.nav.place()}
        onOpen={places.nav.open}
        onBack={places.back}
        statusKind={props.pick()}
        coach={{ message: '' }}
        elapsedMs={null}
        spectator={props.pick() === 'waiting'}
        allowanceLabel={allowance.label()}
        ratingChange={null}
        line={NO_PUZZLE_LINE}
        denial={denial()}
        status="loading"
        hintStage="none"
        canGoForward={false}
        onHint={noop}
        onSolution={noop}
        onRetry={noop}
        onSkip={noop}
        onNext={noop}
        onIncludeAllPuzzles={props.includeAllPuzzles}
        feed={places.feed()}
        result={NO_PUZZLE_RESULT}
        share={null}
        notices={<PuzzleFeedRefusedChangeNotice />}
        probe={props.testLoadingStatus}
      />
    </>
  );
}

function shellPickOf(state: PuzzlePickState): ShellPick {
  return state === 'ready' ? 'loading' : state;
}

/**
 * The puzzle feed's screen in a space: the place machine's stage from the
 * feed's pick and the attempt in the room, its place from what this device
 * opened, and one back control that steps back through the places before
 * leaving for the game's choices.
 */
export function PuzzlePlayScreen(): JSX.Element {
  const {
    backToRoot,
    activePuzzleId,
    pickState,
    attemptSeed,
    readyGeneration,
    startNonce,
    onRequestNext,
    reselectActivePuzzleFromFeed,
    includeAllPuzzles,
    testLoadingStatus,
    startDenial,
  } = usePuzzlePlayScreenState();
  useForgetPlayPlaceOnLeave();

  const timing = usePuzzleReadinessTiming();
  const moveOn = (): void => {
    const from = activePuzzleId();
    if (from !== null) timing.moveOn(from);
    onRequestNext();
  };
  const testPickStatus = (
    <>
      <PuzzleTestLoadingStatus {...testLoadingStatus()} />
      <PuzzleReadinessProbe timing={timing} />
    </>
  );
  const shellPick = createMemo<ShellPick>(() => shellPickOf(pickState()));

  return (
    <Show
      when={activePuzzleId() !== null}
      fallback={
        <PuzzlePlayShell
          backToRoot={backToRoot}
          pick={shellPick}
          testLoadingStatus={testPickStatus}
          onFeedConfigApplied={reselectActivePuzzleFromFeed}
          includeAllPuzzles={includeAllPuzzles}
          startDenial={startDenial}
        />
      }
    >
      <PuzzlePlayer
        timing={timing}
        puzzleId={present(activePuzzleId(), 'activePuzzleId()')}
        playGeneration={attemptSeed()}
        readyGeneration={readyGeneration()}
        startNonce={startNonce()}
        onRequestNext={moveOn}
        onFeedConfigApplied={reselectActivePuzzleFromFeed}
        probe={testPickStatus}
      />
    </Show>
  );
}
