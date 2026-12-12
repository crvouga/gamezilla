import type { PlayMode } from '@libs/game-session-shared-ts/game-session-state';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import { UserUsername } from '@libs/profile-client-ts/user-username';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import { dynamic, type JSX } from '@solidjs/web';
import { createEffect, Show } from 'solid-js';
import {
  FrameBoardMount,
  useBoardLineStatus,
  useFrameBoard,
} from './game-frame-play';
import { useFrameResult } from './game-frame-result';
import type {
  FrameConnection,
  FramePeople,
  FramePhase,
} from './game-frame-view-types';
import { useFrameWatcherCount } from './game-frame-watchers';
import { GameSessionBack } from './game-session-back';
import { useRefusalText } from './game-session-error';
import { useOtherGame } from './game-session-other-game';
import { GAME_SESSION_PLACES } from './game-session-places';
import { GameSessionSetupBoard } from './game-session-private-setup';
import { frameConnection, useFrameStatus } from './game-session-status';
import { GameSessionTest } from './game-session-test';
import { PlayBotsScreenView } from './play-bots-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';
import { SessionDenial } from './session-screen-view';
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

function useGameSessionPlace(
  model: GameSessionScreenModel,
  review: ReturnType<typeof useGameSessionReview>
) {
  const phase = (): FramePhase => model.current()?.status ?? 'none';
  const navigation = useScreenPlace(GAME_SESSION_PLACES, phase);
  createEffect(
    () => navigation.place().screen !== 'moves',
    (away) => {
      if (away) review.returnLive();
    }
  );
  return { phase, ...navigation };
}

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

function returnFromGameSession(
  model: GameSessionScreenModel,
  backFromBoard: FrameProps['onBackFromBoard']
) {
  return (): void => {
    const game = model.current();
    if (game === null) model.back();
    else if (game.status === 'configuring') void model.leaveSetup();
    else backFromBoard(model.underWay() || !model.connected());
  };
}

function useHeardTable(model: GameSessionScreenModel) {
  const watchers = useFrameWatcherCount(model.current);
  const arrival = useSessionCues(model, watchers);
  return { watchers, arrival };
}

function useFrameState(props: FrameProps) {
  const model = props.model;
  const review = useGameSessionReview(model);
  const place = useGameSessionPlace(model, review);
  const heard = useHeardTable(model);
  const live = useLiveCoach(model);
  const reviewed = useFrameReview(model, review, place.place);
  const board = useFrameBoard(model, review, heard.arrival, {
    suggested: () =>
      (review.live() ? live.pointed() : null) ??
      reviewed.pointed(review.displayedPly()),
    reviewing: () => place.place().screen === 'moves',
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
  const leave = returnFromGameSession(model, props.onBackFromBoard);
  const connectionLost = createLossAfterFirstConnection(
    () => frameConnection(model) !== 'online'
  );
  const connection = (): FrameConnection =>
    connectionLost() ? frameConnection(model) : 'online';
  return {
    model,
    review,
    place,
    heard,
    live,
    reviewed,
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
      phase={frame.place.phase()}
      place={frame.place.place()}
      onOpen={frame.place.open}
      onClose={() => {
        frame.place.back();
      }}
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
      onBack={frame.leave}
      onSeek={frame.reviewed.seek}
      onReturnLive={frame.review.returnLive}
      onSelectRecord={frame.review.select}
      onOpenHistory={() => model.openHistory?.()}
    />
  );
}

function GameSessionFrame(props: FrameProps): JSX.Element {
  const frame = useFrameState(props);
  return (
    <>
      <GameSessionBack
        game={frame.model.current()}
        canResign={frame.play().canResign || frame.play().heldResign}
        backWithinGame={frame.place.back}
        leave={frame.leave}
        resign={() => frame.model.choose({ operation: 'resign' })}
      />
      {frame.other.title()}
      <FrameScreenView frame={frame} title={props.title} />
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
