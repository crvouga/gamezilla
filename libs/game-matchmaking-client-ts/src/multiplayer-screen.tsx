import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import { useUnlock } from '@libs/permissions-client-ts/unlock';
import { useDecisionRead } from '@libs/permissions-client-ts/use-can';
import type { MatchedGamesLeft } from '@libs/permissions-shared-ts/matched-game-allowance';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { GameStageBack } from '@libs/spaces-client-ts/game-stage-back';
import { useGameChoicesName } from '@libs/spaces-client-ts/spaces-nav-context';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useGameGoal } from '@pkgs/turn-game-client-ts/turn-games-context';
import { SkeletonContent } from '@pkgs/ui-root-client-ts/skeleton';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import type { MatchedGamesLeftView } from './matchmaking-home-view';
import { MatchmakingScreenView } from './matchmaking-screen-view';
import { MultiplayerBoard, MultiplayerGameStatus } from './multiplayer-board';
import { multiplayerResultShown } from './multiplayer-outcome';
import { MULTIPLAYER_PLACES } from './multiplayer-places';
import { MultiplayerPrivateSetupPanel } from './multiplayer-private-setup';
import { useMultiplayerRatings } from './multiplayer-ratings';
import { searchYou } from './multiplayer-search-you';
import { useReturnInsteadOfSeeking } from './return-to-game-offer';
import { useDeadlineSettle } from './use-deadline-settle';
import { useLowOnTime, useLowOnTimeWarning } from './use-low-on-time';
import { useMatchedGameReady } from './use-matched-game-ready';
import { useMultiplayerControls } from './use-multiplayer-controls';
import { useMultiplayerData } from './use-multiplayer-data';
import {
  useMultiplayerGameCommands,
  useMultiplayerGameView,
} from './use-multiplayer-game-view';
import { useMultiplayerHand } from './use-multiplayer-hand';
import {
  useMultiplayerConfirm,
  useMultiplayerFind,
  useMultiplayerPlaces,
  useMultiplayerStage,
} from './use-multiplayer-places';
import { useMultiplayerPrivateSetup } from './use-multiplayer-private-setup';
import { useMultiplayerSearch } from './use-multiplayer-search';
import type { OwnBoard } from './use-own-board';
import { useOwnBoard } from './use-own-board';

type ScreenProps = {
  readonly motif: GameTileMotif;
  readonly title: string;
  readonly data: ReturnType<typeof useMultiplayerData>;
  readonly controls: ReturnType<typeof useMultiplayerControls>;
  readonly view: OwnBoard;
  readonly onLeave: () => void;
  readonly onBackFromBoard: (personal: boolean) => void;
};

const ALLOWED: Decision = { allowed: true, policyVersion: '' };

function useDenial(
  decision: () => Decision | null,
  testId: string
): () => ReturnType<ReturnType<typeof useDenialView>> | undefined {
  const view = useDenialView({
    get decision() {
      return decision() ?? ALLOWED;
    },
    testId,
  });
  return () => {
    const current = decision();
    return current === null || current.allowed ? undefined : view();
  };
}

function useGamesLeft(
  left: () => MatchedGamesLeft | null
): () => MatchedGamesLeftView | undefined {
  const unlock = useUnlock();
  return () => {
    const shown = left();
    if (shown === null) return undefined;
    const label = unlock.label(shown.unlock);
    return {
      left: shown.left,
      action:
        label === undefined
          ? undefined
          : { label, onPress: () => unlock.run(shown.unlock) },
    };
  };
}

function useMultiplayerAccess(
  data: ScreenProps['data'],
  controlsLoading: () => boolean
) {
  const presence = () => {
    if (!data.hostId() || !data.myId()) return null;
    return data.hostId() === data.myId() ? 'host' : 'guest';
  };
  const watch = useDecisionRead(PERMISSION.gameMultiplayerWatch, () => ({
    spacePresence: presence(),
  }));
  const search = useDecisionRead(PERMISSION.matchmakingView);
  const read = () =>
    data.stored() !== null || presence() !== 'host' ? watch : search;
  const pending = () =>
    data.scopeLoading() || read().isLoading() || controlsLoading();
  const denial = useDenial(
    () => (pending() ? null : read().decision()),
    'multiplayer-access-denial'
  );
  return { pending, denial };
}

function LowOnTimeWarning(props: {
  readonly game: MultiplayerGame;
  readonly myId: string;
}): JSX.Element {
  const low = useLowOnTime(() => props.game);
  useLowOnTimeWarning({
    game: () => props.game,
    myId: () => props.myId,
    low,
  });
  return null;
}

function MatchBoard(
  props: ScreenProps & {
    readonly reviewing: boolean;
    readonly information: JSX.Element;
    readonly preparation: JSX.Element;
    readonly setup: ReturnType<typeof useMultiplayerPrivateSetup>;
    readonly onBoardLine: (line: string | null) => void;
  }
): JSX.Element {
  const sync = useSyncEngine();
  const hand = useMultiplayerHand(props.data.game, props.data.myId);
  const settled = () => !hand.isLoading() && !props.setup.isLoading();
  const live = (): OwnBoard => ({ ...props.view, earlier: () => null });
  return (
    <Show when={props.data.game()}>
      {(game) => (
        <Show when={settled()} fallback={<SkeletonContent variant="board" />}>
          <MultiplayerBoard
            ownSetup={props.setup.own()}
            ownHand={hand.hand()}
            game={game()}
            room={props.data.room()}
            myId={props.data.myId()}
            connected={sync.status().online}
            moving={props.controls.moving()}
            syncKey={props.controls.boardSync()}
            view={props.reviewing ? props.view : live()}
            information={props.information}
            preparation={props.preparation}
            onBoardLine={props.onBoardLine}
            onMove={props.controls.play}
          />
        </Show>
      )}
    </Show>
  );
}

function useMultiplayerScreen(props: ScreenProps) {
  const sync = useSyncEngine();
  useDeadlineSettle({
    game: props.data.game,
    stored: props.data.stored,
    online: () => sync.status().online,
    settle: props.controls.settle,
    refresh: sync.refreshQueries,
  });
  const { denial, pending } = useMultiplayerAccess(
    props.data,
    props.controls.loading
  );
  const stage = useMultiplayerStage(
    props.data,
    () => denial() !== undefined,
    pending
  );
  const goal = useGameGoal();
  const confirm = useMultiplayerConfirm(props.data, props.controls);
  return {
    denial,
    stage,
    goal: () => goal(props.data.gameId()),
    result: () => {
      const game = props.data.game();
      return game === null || game.outcome === 'ongoing'
        ? undefined
        : multiplayerResultShown(game, props.data.myId());
    },
    nav: useMultiplayerPlaces(stage, props.view.returnToCurrent),
    commandDenial: useDenial(
      props.controls.denial,
      'multiplayer-command-denial'
    ),
    confirm,
    you: searchYou(props.data.myId),
    commands: useMultiplayerGameCommands(
      props.controls,
      props.view,
      confirm.open
    ),
    search: useMultiplayerSearch(props.data.search, () => props.motif),
    ratings: useMultiplayerRatings(props.data.gameId, props.data.ratings),
    setup: useMultiplayerPrivateSetup(props.data.game, props.data.myId),
    finding: useMultiplayerFind(props.data),
    returnToGame: useReturnInsteadOfSeeking(props.controls.returnInstead),
    gamesLeft: useGamesLeft(props.controls.matchedGamesLeft),
    game: useMultiplayerGameView(props.data, props.view),
    boardLine: createSignal<string | null>(null),
  };
}

function MatchStatus(
  props: Pick<ScreenProps, 'data'> & { readonly boardLine: string | null }
): JSX.Element {
  return (
    <Show when={props.data.game()}>
      {(game) => (
        <MultiplayerGameStatus
          game={game()}
          myId={props.data.myId()}
          boardLine={props.boardLine}
        />
      )}
    </Show>
  );
}

function MatchedGameBack(
  props: ScreenProps & {
    screen: ReturnType<typeof useMultiplayerScreen>;
    leave: () => void;
  }
): JSX.Element {
  const { t } = useLingui();
  const choices = useGameChoicesName();
  const home = () =>
    props.screen.nav.place().screen ===
    MULTIPLAYER_PLACES.home[props.screen.stage()].screen;
  return (
    <GameStageBack
      gameId={props.data.game()?.id ?? null}
      action={props.screen.game()?.leave ?? null}
      message={
        props.screen.game()?.leave === 'abort'
          ? t`The game ends with no result and no rating change.`
          : props.screen.confirm.manyPlayers()
            ? t`The round will end in a draw for all players.`
            : t`Your opponent will win this game.`
      }
      backWithinGame={props.screen.nav.back}
      returnToSpaceScreen={props.leave}
      submit={(action) =>
        action === 'abort' ? props.controls.abort() : props.controls.resign()
      }
      label={home() ? choices() : undefined}
    />
  );
}

function SetupSlot(props: {
  readonly data: ScreenProps['data'];
  readonly setup: ReturnType<typeof useMultiplayerPrivateSetup>;
  readonly choose: (setup: string) => Promise<void>;
}): JSX.Element {
  return (
    <Show when={props.data.game()}>
      {(game) => (
        <MultiplayerPrivateSetupPanel
          game={game()}
          setup={props.setup}
          onChoose={props.choose}
        />
      )}
    </Show>
  );
}

function leaveAction(props: ScreenProps): () => void {
  return () => {
    if (props.data.game() === null) props.onLeave();
    else
      props.onBackFromBoard(
        !props.data.participant() && props.data.game()?.outcome === 'ongoing'
      );
  };
}

function MatchedGameChrome(
  props: ScreenProps & {
    screen: ReturnType<typeof useMultiplayerScreen>;
    leave: () => void;
  }
): JSX.Element {
  return (
    <>
      <MatchedGameBack {...props} />
      <Show when={props.data.game()}>
        {(game) => <LowOnTimeWarning game={game()} myId={props.data.myId()} />}
      </Show>
    </>
  );
}

function MultiplayerContent(props: ScreenProps): JSX.Element {
  const data = props.data;
  const controls = props.controls;
  const sync = useSyncEngine();
  const screen = useMultiplayerScreen(props);
  const leave = leaveAction(props);
  return (
    <>
      <MatchedGameChrome {...props} screen={screen} leave={leave} />
      <MatchmakingScreenView
        title={props.title}
        goal={screen.goal()}
        stage={screen.stage()}
        place={screen.nav.place()}
        onOpen={screen.nav.open}
        onBack={() => screen.nav.back()}
        onLeave={props.onLeave}
        denial={screen.denial()}
        commandDenial={screen.commandDenial()}
        error={controls.error()}
        online={sync.status().online}
        find={screen.finding.find()}
        onChooseTimeControl={screen.finding.choose}
        onFind={controls.begin}
        returnTo={controls.returnInstead() ?? undefined}
        onReturn={screen.returnToGame}
        gamesLeft={screen.gamesLeft()}
        search={screen.search()}
        onStop={controls.stop}
        you={screen.you}
        ratings={screen.ratings()}
        game={screen.game()}
        commands={screen.commands}
        confirming={screen.confirm.confirming()}
        manyPlayers={screen.confirm.manyPlayers()}
        onConfirm={screen.confirm.run}
        onCloseConfirm={screen.confirm.close}
        setup={
          <SetupSlot
            data={data}
            setup={screen.setup}
            choose={controls.chooseSetup}
          />
        }
        board={(slots) => (
          <MatchBoard
            {...props}
            setup={screen.setup}
            reviewing={screen.nav.place().screen === 'moves'}
            information={slots.information}
            preparation={slots.setup}
            onBoardLine={screen.boardLine[1]}
          />
        )}
        status={<MatchStatus data={data} boardLine={screen.boardLine[0]()} />}
        result={screen.result()}
      />
    </>
  );
}

export default function MultiplayerScreen(props: {
  motif: GameTileMotif;
  gameId: string;
  onBack: () => void;
  onBackFromBoard: (personal: boolean) => void;
  title: string;
}): JSX.Element {
  const data = useMultiplayerData(() => props.gameId);
  const controls = useMultiplayerControls(data);
  const view = useOwnBoard(data.game);
  useMatchedGameReady(() => {
    const gameId = data.stored()?.id ?? null;
    return {
      seeking: data.myId() !== '' && data.myId() === data.hostId(),
      waiting: data.search()?.standing === 'waiting',
      gameId,
      playable: gameId !== null && data.game()?.id === gameId,
    };
  });
  return (
    <MultiplayerContent
      motif={props.motif}
      title={props.title}
      data={data}
      controls={controls}
      view={view}
      onLeave={props.onBack}
      onBackFromBoard={props.onBackFromBoard}
    />
  );
}
