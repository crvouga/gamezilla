import { mock } from 'bun:test';
import {
  MatchmakingScreenView,
  type MatchmakingScreenViewProps,
} from '@libs/game-matchmaking-client-ts/matchmaking-screen-view';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
} from '@libs/game-matchmaking-client-ts/multiplayer-game-view';
import {
  MULTIPLAYER_PLACES,
  type MultiplayerPlace,
  type MultiplayerStage,
} from '@libs/game-matchmaking-client-ts/multiplayer-places';
import { useMultiplayerPlaces } from '@libs/game-matchmaking-client-ts/use-multiplayer-places';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, flush } from 'solid-js';

const accepted = () => mock(() => Promise.resolve());

export const GAME: MultiplayerGameView = {
  players: 2,
  leave: 'resign',
  draw: 'offer',
  rematch: 'none',
  newOpponent: false,
  flip: { flipped: false },
  moves: {
    moves: [
      { ply: 1, san: 'e4', numbering: '1.', name: '1. e4' },
      { ply: 2, san: 'e5', numbering: '', name: '1... e5' },
    ],
    shownPly: 2,
    reviewing: null,
  },
  record: null,
};

export const FINISHED: MultiplayerGameView = {
  ...GAME,
  leave: null,
  draw: 'none',
  rematch: 'offer',
  newOpponent: true,
  record: { record: '1. e4 e5 1-0', finalPosition: 'final' },
};

function commands(): MultiplayerGameCommands {
  return {
    offerDraw: accepted(),
    acceptDraw: accepted(),
    declineDraw: accepted(),
    offerRematch: accepted(),
    acceptRematch: accepted(),
    declineRematch: accepted(),
    newOpponent: accepted(),
    ask: mock(() => undefined),
    flip: mock(() => undefined),
    chooseMove: mock(() => undefined),
    stepBack: mock(() => undefined),
    stepForward: mock(() => undefined),
    goToStart: mock(() => undefined),
    returnToCurrent: mock(() => undefined),
    copy: accepted(),
  };
}

type Overrides = Partial<
  Omit<MatchmakingScreenViewProps, 'stage' | 'place' | 'onOpen' | 'onBack'>
>;

function base(): Omit<
  MatchmakingScreenViewProps,
  'stage' | 'place' | 'onOpen' | 'onBack'
> {
  return {
    title: 'Connect Four',
    onLeave: mock(() => undefined),
    error: null,
    online: true,
    find: { players: 2, timed: false, timeControl: '5+0' },
    onChooseTimeControl: mock(() => undefined),
    onFind: accepted(),
    search: {
      players: 2,
      gameName: 'Chess',
      motif: 'checkered',
      timeControl: '5+0',
      seconds: 3,
    },
    onStop: accepted(),
    ratings: [{ pool: 'game', rating: 1512, games: 7 }],
    game: GAME,
    commands: commands(),
    confirming: null,
    manyPlayers: false,
    onConfirm: accepted(),
    onCloseConfirm: mock(() => undefined),
    result: {
      tone: 'won',
      title: 'You won the multiplayer game.',
      caption: 'By resignation.',
    },
  };
}

type PlacesNav = ReturnType<typeof useMultiplayerPlaces>;

function PlacesScreen(props: {
  readonly screen: Omit<
    MatchmakingScreenViewProps,
    'stage' | 'place' | 'onOpen' | 'onBack'
  >;
  readonly stage: MultiplayerStage;
  readonly nav: PlacesNav;
  readonly chosen: string | null;
  readonly setChosen: (value: string) => void;
}): JSX.Element {
  return (
    <MatchmakingScreenView
      {...props.screen}
      stage={props.stage}
      place={props.nav.place()}
      find={{
        ...props.screen.find,
        timeControl: props.chosen ?? props.screen.find.timeControl,
      }}
      onChooseTimeControl={props.setChosen}
      onOpen={props.nav.open}
      onBack={() => props.nav.back()}
      board={(slots) => (
        <GameBoardStage
          information={slots.information}
          feedback={slots.feedback}
        >
          {slots.setup}
          <p data-testid="slot-board">board</p>
        </GameBoardStage>
      )}
      status={<p data-testid="slot-status">status</p>}
      setup={<p data-testid="slot-setup">setup</p>}
    />
  );
}

export function mountPlaces(options: {
  readonly stage: MultiplayerStage;
  readonly open?: Exclude<MultiplayerPlace['screen'], 'ratings'>;
  readonly width?: number;
  readonly props?: Overrides;
}) {
  const time = createHarnessClock();
  const [stage, setStage] = createSignal(options.stage);
  const [props, setProps] = createSignal({ ...base(), ...options.props });
  const [chosen, setChosen] = createSignal<string | null>(null);
  let place: () => MultiplayerPlace = () => MULTIPLAYER_PLACES.home.idle;
  let back: () => boolean = () => false;
  function Places(): JSX.Element {
    const nav = useMultiplayerPlaces(stage, () =>
      props().commands.returnToCurrent()
    );
    createEffect(
      () => options.open,
      (open) => {
        if (open !== undefined) nav.open({ screen: open });
      }
    );
    place = nav.place;
    back = nav.back;
    return (
      <PlacesScreen
        screen={props()}
        stage={stage()}
        nav={nav}
        chosen={chosen()}
        setChosen={setChosen}
      />
    );
  }
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: options.width ?? 390, height: 900 }}>
        <SurfaceStackProvider>
          <Places />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  flush();
  return {
    ...view,
    props,
    place: () => place().screen,
    back: () => settled(back),
    setStage: (next: MultiplayerStage) => settled(() => setStage(next)),
    set: (next: Overrides) =>
      settled(() => setProps((current) => ({ ...current, ...next }))),
  };
}

function settled<Result>(change: () => Result): Result {
  const result = change();
  flush();
  return result;
}
