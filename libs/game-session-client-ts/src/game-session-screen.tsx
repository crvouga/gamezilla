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
import { useFrameOpponents, useFrameTable } from './use-frame-seats';
import { useFrameSetup } from './use-frame-setup';
import { useGameSessionReview } from './use-game-session-review';
import type { GameSessionScreenModel } from './use-game-session-screen';
import { useGameSessionScreen } from './use-game-session-screen';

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
    board: () => ({
      boardFit: shown()?.frame.boardFit,
      boardAlign: shown()?.frame.boardAlign,
      menuMatchCommands: shown()?.frame.menuMatchCommands,
      boardWorkspace: shown()?.frame.boardWorkspace === true,
    }),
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

function useFrameEntry(model: FrameProps['model']) {
  const opponents = useFrameOpponents(model);
  return () => ({
    canCreate: model.canCreate(),
    quickStart: model.quickStart(),
    sides: model.sides(),
    opponents: opponents(),
  });
}

function useFrameSession(props: FrameProps) {
  const model = props.model;
  const review = useGameSessionReview(model);
  const place = useGameSessionPlace(model, review);
  const board = useFrameBoard(model, review);
  const refusal = useRefusalText();
  const status = useStageStatus(model, board);
  const watchers = useFrameWatcherCount(model.current);
  const setup = useFrameSetup(model);
  const entry = useFrameEntry(model);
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
    board,
    refusal,
    status,
    watchers,
    setup,
    entry,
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

type FrameSession = ReturnType<typeof useFrameSession>;

function FrameBackCommand(props: { readonly session: FrameSession }) {
  const session = props.session;
  return (
    <GameSessionBack
      game={session.model.current()}
      canResign={session.play().canResign || session.play().heldResign}
      backWithinGame={session.place.back}
      leave={session.leave}
      resign={() => session.model.choose({ operation: 'resign' })}
    />
  );
}

function FrameScreenElement(props: {
  readonly session: FrameSession;
  readonly title: JSX.Element;
}): JSX.Element {
  const session = props.session;
  const model = session.model;
  const Screen = session.Screen;
  return (
    <Screen
      title={session.shown.name() ?? props.title}
      goal={session.shown.goal()}
      otherGame={session.other.notice()}
      phase={session.place.phase()}
      place={session.place.place()}
      onOpen={session.place.open}
      onClose={() => {
        session.place.back();
      }}
      viewerSide={model.mySide()}
      watchers={session.watchers()}
      connection={session.connection()}
      error={session.refusal(model.error(), model.current()?.fen)}
      stopped={model.simulation.error()}
      onReopen={() => model.simulation.restart()}
      status={session.status()}
      {...session.entry()}
      setup={session.setup()}
      table={session.table()}
      play={session.play()}
      result={session.result()}
      next={session.next()}
      record={session.record()}
      board={<FrameBoardMount board={session.board} />}
      setupBoard={<GameSessionSetupBoard model={model} />}
      boardState={session.boardState()}
      {...session.shown.board()}
      people={PEOPLE}
      onChoose={model.choose}
      onReady={model.ready}
      onStartBots={model.startBots}
      onChallenge={model.challenge}
      onRandomSetup={async () => {
        model.privateSetup.random();
      }}
      onBack={session.leave}
      onSeek={session.review.seek}
      onReturnLive={session.review.returnLive}
      onSelectRecord={session.review.select}
      onOpenHistory={() => model.openHistory?.()}
    />
  );
}

function GameSessionFrame(props: FrameProps): JSX.Element {
  const session = useFrameSession(props);
  return (
    <>
      <FrameBackCommand session={session} />
      {session.other.title()}
      <FrameScreenElement session={session} title={props.title} />
      <GameSessionTest model={session.model} review={session.review} />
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
