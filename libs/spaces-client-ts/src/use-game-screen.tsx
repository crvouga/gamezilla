import {
  GAME_HOME_SCREEN,
  GamesRoomAttr,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
} from 'solid-js';
import { useGamesRegistry } from './games-registry-context';
import { encodeSpaceActionKey } from './space-home-actions';
import { useSpaceOpenRooms } from './space-open-rooms-store';
import { useSpaceRoomSessionId } from './space-room-context';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from './use-space-room-selector';

export type GameScreen = {
  readonly screen: Accessor<string>;
  readonly show: (screen: string) => void;
  readonly showChoices: () => void;
};

function useSharedGameScreen(): GameScreen {
  const screen = useSpaceRoomSelector(GamesRoomAttr.screen.from);
  const dispatch = useSpaceRoomDispatch();
  const show = (next: string): void => {
    dispatch(ShowGameScreen({ screen: next }));
  };
  return {
    screen,
    show,
    showChoices: () => show(GAME_HOME_SCREEN),
  };
}

export type VisitedGameScreen = GameScreen & {
  readonly showInRoom: (screen: string) => void;
  readonly backFromBoard: (personal: boolean) => void;
};
const ScreenContext = createContext<VisitedGameScreen | null>(null);

export type GameScreenArrival = 'chosen' | 'restored';

type ShownScreen = {
  readonly screen: string;
  readonly arrival: GameScreenArrival;
};

const ArrivalContext = createContext<Accessor<GameScreenArrival> | null>(null);

export function createScreenArrival(
  screen: Accessor<string>,
  chooses: Accessor<boolean> = () => true
): Accessor<GameScreenArrival> {
  const shown = createMemo<ShownScreen>((previous) => {
    const next = screen();
    if (previous === undefined) return { screen: next, arrival: 'restored' };
    return previous.screen === next
      ? previous
      : { screen: next, arrival: chooses() ? 'chosen' : 'restored' };
  });
  return () => shown().arrival;
}

export function useGameScreenArrival(): Accessor<GameScreenArrival> {
  return useContext(ArrivalContext) ?? (() => 'restored');
}

function useRecordShownScreen(
  screen: Accessor<string>,
  game: Accessor<string>,
  space: Accessor<string | null>
): void {
  const games = useGamesRegistry();
  const rooms = useSpaceOpenRooms();
  createEffect(
    () => {
      const shown = screen();
      const id = game();
      const recordable =
        shown !== GAME_HOME_SCREEN &&
        (games
          .find((entry) => entry.id === id)
          ?.actions?.some((action) => action.screen === shown) ??
          false);
      return [space(), id, shown, recordable] as const;
    },
    ([spaceId, gameId, shown, recordable]) => {
      if (spaceId !== null) rooms.history.visit(spaceId, gameId, shown);
      if (!recordable) return;
      const key = encodeSpaceActionKey(gameId, shown);
      if (rooms.recentActions.getSnapshot()[0] !== key) {
        rooms.recentActions.touch(key);
      }
    }
  );
}

/** The room keeps playing while someone steps away from its board on their device. */
export function GameScreenProvider(props: {
  readonly game: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const shared = useSharedGameScreen();
  const session = useSpaceSessionStatus();
  const space = useSpaceRoomSessionId();
  const history = useSpaceOpenRooms().history;
  const [personal, setPersonal] = createSignal<string | null>(() => {
    shared.screen();
    space();
    props.game;
    return null;
  });
  createEffect(
    () => session?.readOnly ?? false,
    (following) => {
      if (following) setPersonal(null);
    }
  );
  const screen = createMemo(() =>
    session?.readOnly ? shared.screen() : (personal() ?? shared.screen())
  );
  useRecordShownScreen(screen, () => props.game, space);
  const show = (next: string): void => {
    if (session?.readOnly) return;
    if (personal() === null) shared.show(next);
    else setPersonal(next === shared.screen() ? null : next);
  };
  const navigation = {
    screen,
    show,
    showChoices: () => show(GAME_HOME_SCREEN),
    showInRoom: (next: string) => {
      if (session?.readOnly) return;
      setPersonal(null);
      if (next !== shared.screen()) shared.show(next);
    },
    backFromBoard: (onlyHere: boolean) => {
      if (session?.readOnly) return;
      const next = history.back(space() ?? '', props.game, screen());
      if (onlyHere) setPersonal(next);
      else show(next);
    },
  };
  const arrival = createScreenArrival(screen, () => !session?.readOnly);
  return (
    <ScreenContext value={navigation}>
      <ArrivalContext value={arrival}>{props.children}</ArrivalContext>
    </ScreenContext>
  );
}

export function useGameScreen(): GameScreen {
  return useContext(ScreenContext) ?? useSharedGameScreen();
}

export function useVisitedGameScreen(): VisitedGameScreen {
  const navigation = useContext(ScreenContext);
  if (!navigation) throw new Error('GameScreenProvider missing');
  return navigation;
}

export function useOpenSpaceGameScreen(): (
  game: string,
  screen: string
) => void {
  const selected = useSpaceRoomSelector(GamesRoomAttr.selected.from);
  const dispatch = useSpaceRoomDispatch();
  const navigation = useGameScreen();
  return (game, screen) => {
    if (selected() === game) {
      navigation.show(screen);
      return;
    }
    dispatch(SelectGame({ game }));
    dispatch(ShowGameScreen({ screen }));
  };
}
