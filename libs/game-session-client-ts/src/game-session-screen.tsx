import type { PlayMode } from '@libs/game-session-shared-ts/game-session-state';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import { UserUsername } from '@libs/profile-client-ts/user-username';
import { ModeScreens } from '@libs/spaces-client-ts/mode-screens';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useModeVisit } from '@libs/spaces-client-ts/use-mode-visit';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { dynamic, type JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import {
  FrameBoardMount,
  useBoardLineStatus,
  useFrameBoard,
} from './game-frame-play';
import { useFrameResult } from './game-frame-result';
import { createFrameConfirm, FrameConfirmDialog } from './game-frame-shell';
import type { FrameConnection, FramePeople } from './game-frame-view-types';
import { useFrameWatcherCount } from './game-frame-watchers';
import { useRefusalText } from './game-session-error';
import { useOtherGame } from './game-session-other-game';
import { GameSessionSetupBoard } from './game-session-private-setup';
import { frameConnection, useFrameStatus } from './game-session-status';
import { GameSessionTest } from './game-session-test';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';
import { framePlays, SessionDenial } from './session-screen-view';
import { createLossAfterFirstConnection } from './settled-connection-loss';
import {
  useFrameBoardState,
  useFrameNext,
  useFramePlay,
  useFrameRecord,
} from './use-frame-play';
import { useFrameReview } from './use-frame-review';
import { useFrameOpponents, useFrameTable } from './use-frame-seats';
import { useFrameSetup } from './use-frame-setup';
import { useGameSessionReview } from './use-game-session-review';
import type { GameSessionScreenModel } from './use-game-session-screen';
import { useGameSessionScreen } from './use-game-session-screen';
import { useLiveCoach } from './use-live-coach';
import { useSessionCues } from './use-session-cues';

const views = {
  'vs-human': PlayFriendScreenView,
  'vs-bot': PlayBotsScreenView,
};

const PEOPLE: FramePeople = {
  name: (person, bold) => (
    <UserUsername
      profileId={person}
      withAt={false}
      variant={bold === true ? 'bodyBold' : undefined}
    />
  ),
  avatar: (person, size) => (
    <UserProfileAvatar profileId={person} size={size} />
  ),
};

type FrameProps = {
  model: GameSessionScreenModel;
  title: JSX.Element;
  onBackFromBoard: (personal: boolean) => void;
  mode: PlayMode;
};

function useFramePresentationFacts(model: FrameProps['model']) {
  const presentation = useGamePresentation();
  const shown = () => {
    const game = model.current();
    return game === null ? undefined : presentation(game.fen);
  };
  return {
    name: (): string | undefined => shown()?.name(),
    goal: (): string | undefined => shown()?.goal?.(),
    ruleReminder: (): string | undefined => shown()?.ruleReminder?.(),
    boardFit: () => shown()?.frame.boardFit,
    directBoard: () => shown()?.directBoard,
    canFlip: () => shown()?.canFlip,
    boardAlign: () => shown()?.frame.boardAlign,
    boardWorkspace: () => shown()?.frame.boardWorkspace === true,
  };
}

function useStageStatus(
  model: GameSessionScreenModel,
  board: ReturnType<typeof useFrameBoard>
) {
  return useBoardLineStatus(
    useFrameStatus(model),
    board,
    () => model.current()?.status === 'active'
  );
}

function useLeavePlay(
  model: GameSessionScreenModel,
  canResign: () => boolean,
  backFromBoard: FrameProps['onBackFromBoard']
) {
  const visit = useModeVisit();
  const confirm = createFrameConfirm();
  const leave = (): void => {
    const game = model.current();
    if (game === null) return;
    const away = (): void => visit.dismiss(game.id);
    if (game.status !== 'active') return away();
    if (canResign()) return confirm.ask('resign', away);
    backFromBoard(true);
  };
  return { confirm, leave };
}

function useShownConnection(model: GameSessionScreenModel) {
  const lost = createLossAfterFirstConnection(
    () => frameConnection(model) !== 'online'
  );
  return (): FrameConnection => (lost() ? frameConnection(model) : 'online');
}

function useHeardTable(model: GameSessionScreenModel) {
  const watchers = useFrameWatcherCount(model.current);
  const arrival = useSessionCues(model, watchers);
  return { watchers, arrival };
}

function useFrameState(props: FrameProps) {
  const model = props.model;
  const review = useGameSessionReview(model);
  const heard = useHeardTable(model);
  const live = useLiveCoach(model);
  const reviewed = useFrameReview(model, review);
  const [reviewing, setReviewing] = createSignal(false);
  const board = useFrameBoard(model, review, heard.arrival, {
    suggested: () =>
      (review.live() ? live.pointed() : null) ??
      reviewed.pointed(review.displayedPly()),
    reviewing,
  });
  const refusal = useRefusalText();
  const status = useStageStatus(model, board);
  const setup = useFrameSetup(model);
  const opponents = useFrameOpponents(model);
  const table = useFrameTable(model, board);
  const play = useFramePlay(model, board);
  const result = useFrameResult(model);
  const next = useFrameNext(model);
  const record = useFrameRecord(model, review);
  const boardState = useFrameBoardState(model, review, board);
  const shown = useFramePresentationFacts(model);
  const other = useOtherGame(model, shown.name);
  const Screen = dynamic(() => views[model.current()?.mode ?? props.mode]);
  const leave = useLeavePlay(
    model,
    () => play().canResign || play().heldResign,
    props.onBackFromBoard
  );
  const connection = useShownConnection(model);
  return {
    model,
    review,
    heard,
    live,
    reviewed,
    setReviewing,
    board,
    refusal,
    status,
    setup,
    opponents,
    table,
    play,
    result,
    next,
    record,
    boardState,
    shown,
    other,
    Screen,
    leave,
    connection,
  };
}

type FrameState = ReturnType<typeof useFrameState>;

type FrameScreenViewProps = {
  readonly frame: FrameState;
  readonly title: JSX.Element;
};

function FrameScreenView(props: FrameScreenViewProps): JSX.Element {
  const frame = props.frame;
  const model = frame.model;
  return (
    <frame.Screen
      title={frame.shown.name() ?? props.title}
      goal={frame.shown.goal()}
      ruleReminder={frame.shown.ruleReminder()}
      otherGame={frame.other.notice()}
      phase={model.current()?.status ?? 'none'}
      confirm={frame.leave.confirm}
      viewerSide={model.mySide()}
      watchers={frame.heard.watchers()}
      connection={frame.connection()}
      error={frame.refusal(model.error(), model.current()?.fen)}
      stopped={model.simulation.error()}
      onReopen={() => model.simulation.restart()}
      status={frame.status()}
      canCreate={model.canCreate()}
      quickStart={model.quickStart()}
      sides={model.sides()}
      opponents={frame.opponents()}
      setup={frame.setup()}
      table={frame.table()}
      play={frame.play()}
      result={frame.result()}
      next={frame.next()}
      record={frame.record()}
      coach={frame.live.coach()}
      coachReview={frame.reviewed.review()}
      board={<FrameBoardMount board={frame.board} />}
      setupBoard={<GameSessionSetupBoard model={model} />}
      boardState={frame.boardState()}
      boardFit={frame.shown.boardFit()}
      directBoard={frame.shown.directBoard()}
      canFlip={frame.shown.canFlip()}
      boardAlign={frame.shown.boardAlign()}
      boardWorkspace={frame.shown.boardWorkspace()}
      people={PEOPLE}
      onChoose={model.choose}
      onReady={model.ready}
      onStartBots={model.startBots}
      onChallenge={model.challenge}
      onRandomSetup={async () => {
        model.privateSetup.random();
      }}
      onBack={frame.leave.leave}
      onSeek={frame.reviewed.seek}
      onReturnLive={frame.review.returnLive}
      onReviewing={frame.setReviewing}
      onSelectRecord={frame.review.select}
      onOpenHistory={() => model.openHistory?.()}
    />
  );
}

function GameSessionFrame(props: FrameProps): JSX.Element {
  const frame = useFrameState(props);
  const screen = () => <FrameScreenView frame={frame} title={props.title} />;
  return (
    <>
      {frame.other.title()}
      <ModeScreens
        playing={framePlays(frame.model.current()?.status ?? 'none')}
        setup={screen}
        play={screen}
        leavePlay={frame.leave.leave}
        leaveSetup={() => void frame.model.leaveSetup()}
      />
      <FrameConfirmDialog
        confirm={frame.leave.confirm}
        onChoose={frame.model.choose}
        beforeGame={frame.model.current()?.status === 'configuring'}
        drawnByResigning={frame.model.sides().length > 2}
      />
      <GameSessionTest model={frame.model} review={frame.review} />
    </>
  );
}

export type PlayScreenProps = {
  gameId: string;
  onBack: () => void;
  title?: string;
  onHistory?: () => void;
  onBackFromBoard: (personal: boolean) => void;
};

type WiredPlay = {
  readonly mode: PlayMode;
  readonly fallbackTitle: JSX.Element;
};

export function WiredPlayScreen(
  props: PlayScreenProps & WiredPlay
): JSX.Element {
  const spaceId = useSpaceRoomSessionId();
  return (
    <Show when={spaceId()} keyed>
      {(_room) => <RoomPlayScreen {...props} />}
    </Show>
  );
}

function RoomPlayScreen(props: PlayScreenProps & WiredPlay): JSX.Element {
  const model = useGameSessionScreen(
    props.mode,
    props.onBack,
    () => props.gameId,
    props.onHistory
  );
  const title = (): JSX.Element => props.title ?? props.fallbackTitle;
  const choices = useGameChoicesName();
  return (
    <>
      <DecisionGate
        decision={model.watchDecision()}
        testId="game-session-denial"
        denied={(denial) => (
          <>
            <DefineBackButton onPress={model.back} label={choices()} />
            <SessionDenial mode={props.mode} title={title()} denial={denial} />
          </>
        )}
      >
        <GameSessionFrame
          model={model}
          title={title()}
          onBackFromBoard={props.onBackFromBoard}
          mode={props.mode}
        />
      </DecisionGate>
    </>
  );
}
