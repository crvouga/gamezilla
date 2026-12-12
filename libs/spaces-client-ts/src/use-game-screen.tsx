import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  GAME_HOME_SCREEN,
  GamesRoomAttr,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  Show,
  useContext,
} from 'solid-js';
import { useGamesRegistry } from './games-registry-context';
import { encodeSpaceActionKey } from './space-home-actions';
import { useSpaceOpenRooms } from './space-open-rooms-store';
import { useSpaceRoomSessionId } from './space-room-context';
import { useSpaceCan } from './use-space-can';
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

function HostLeadsNotice(): JSX.Element {
  return (
    <Text variant="caption" testId={Handles.spaceHostLeads}>
      <Trans>The host leads this space. You follow along.</Trans>
    </Text>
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
  const canShow = useSpaceCan(() => space() ?? '', PERMISSION.spacesShowScreen);
  const [personal, setPersonal] = createSignal<string | null>(() => {
    shared.screen();
    space();
    props.game;
    return null;
  });
  const [hostLeads, setHostLeads] = createSignal<boolean>(() => {
    shared.screen();
    return false;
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
  const lead = (next: string): void => {
    if (next === shared.screen()) return;
    if (canShow()) shared.show(next);
    else setHostLeads(true);
  };
  const show = (next: string): void => {
    if (session?.readOnly) return;
    if (personal() === null) lead(next);
    else setPersonal(next === shared.screen() ? null : next);
  };
  const navigation = {
    screen,
    show,
    showChoices: () => show(GAME_HOME_SCREEN),
    showInRoom: (next: string) => {
      if (session?.readOnly) return;
      setPersonal(null);
      lead(next);
    },
    backFromBoard: (onlyHere: boolean) => {
      if (session?.readOnly) return;
      const next = history.back(space() ?? '', props.game, screen());
      if (onlyHere || !canShow()) setPersonal(next);
      else show(next);
    },
  };
  return (
    <ScreenContext value={navigation}>
      <Show when={hostLeads()}>
        <HostLeadsNotice />
      </Show>
      {props.children}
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
