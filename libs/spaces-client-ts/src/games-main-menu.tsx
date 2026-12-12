import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { GameClientDefinition } from '@libs/spaces-shared-ts/game';
import type { SelectedGameId } from '@libs/spaces-shared-ts/games';
import { GamesRoomAttr, ShowGameScreen } from '@libs/spaces-shared-ts/games';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { isDeferredDownloadError } from '@pkgs/async-root-client-ts/deferred-component';
import { createOriginAvailabilitySnapshot } from '@pkgs/http-client-client-ts/solid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  Errored,
  Show,
  untrack,
} from 'solid-js';
import { GameSetupModeContext } from './game-setup-mode';
import { useGamesRegistry } from './games-registry-context';
import { useSpacePresence } from './public-use-space-presence';
import { encodeSpaceActionKey } from './space-home-actions';
import { SpaceHomeScreenView } from './space-home-screen-view';
import { useSpaceOpenRooms } from './space-open-rooms-store';
import { SPACE_GAME_PARAM } from './space-routes';
import { useSpaceSessionUi } from './space-session-ui-context';
import { DefineBackButton } from './spaces-nav-context';
import {
  type StoredBrowse,
  useOfflineGameBrowse,
} from './use-offline-game-browse';
import { useSpaceCan } from './use-space-can';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from './use-space-room-selector';
import { useSpaceViewerCan } from './use-space-viewer-can';

function useOpenLinkedGame(
  games: readonly GameClientDefinition[],
  selectedGame: () => SelectedGameId,
  canSelectGame: () => boolean,
  onSelectGame: (game: SelectedGameId) => void
): void {
  const params = useLocalSearchParams<{ game?: string | undefined }>();
  const session = useSpaceSessionStatus();
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const engine = useSyncEngine();
  createEffect(
    () => {
      const game = params()[SPACE_GAME_PARAM];
      if (
        game === undefined ||
        !canSelectGame() ||
        session?.readOnly ||
        (engine.status().online && !synced())
      )
        return undefined;
      return games.find((g) => g.id === game)?.id;
    },
    (linked) => {
      if (linked !== undefined && linked !== untrack(selectedGame))
        untrack(() => onSelectGame(linked));
    }
  );
}

function gameModes(
  games: readonly GameClientDefinition[],
  game: GameClientDefinition
) {
  const family = game.family ?? game.id;
  return games.flatMap((each) =>
    (each.family ?? each.id) === family && each.mode !== undefined
      ? [{ key: each.id, label: each.mode.name }]
      : []
  );
}

function HostChoosesNotice(): JSX.Element {
  return (
    <Text variant="caption" testId={Handles.spaceHostChoosesGame}>
      <Trans>The host picks the game for this space.</Trans>
    </Text>
  );
}

type GamesProps = {
  readonly games: readonly GameClientDefinition[];
  readonly canSelectGame: boolean;
  readonly chooseGame: (game: SelectedGameId) => void;
};

function OfflineGameDownloadFallback(props: {
  readonly gameTitle: string;
  readonly canSelectGame: boolean;
  readonly onRetry: () => void;
  readonly onBackToGames: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const backToGames = (): void => {
    props.onBackToGames();
    props.onRetry();
  };
  return (
    <ScrollView grow flushEdge={false}>
      <Show when={props.canSelectGame}>
        <DefineBackButton onPress={backToGames} label={t`Games`} />
      </Show>
      <ErrorState
        icon={WifiOffIcon}
        title={t`Couldn’t open ${props.gameTitle}`}
        body={t`Connect to the internet to download this screen, then try again. Anything already saved on this device is kept.`}
        retry={{ label: t`Try again`, onClick: props.onRetry }}
        secondary={
          props.canSelectGame
            ? { label: t`Back to games`, onClick: backToGames }
            : undefined
        }
      />
    </ScrollView>
  );
}

function SelectedGameMenu(
  props: GamesProps & {
    readonly game: GameClientDefinition;
    readonly hostChooses: boolean;
    readonly offline: boolean;
    readonly onBackToGames: () => void;
  }
): JSX.Element {
  return (
    <>
      <Show when={props.hostChooses}>
        <HostChoosesNotice />
      </Show>
      <GameSetupModeContext
        value={{
          segments: gameModes(props.games, props.game),
          selected: props.game.id,
          get onSelect() {
            return props.canSelectGame ? props.chooseGame : undefined;
          },
        }}
      >
        <Errored
          fallback={(error, reset) => {
            const thrown = untrack(error);
            if (
              !isDeferredDownloadError(thrown) ||
              !untrack(() => props.offline)
            ) {
              throw thrown;
            }
            return (
              <OfflineGameDownloadFallback
                gameTitle={props.game.title}
                canSelectGame={props.canSelectGame}
                onRetry={reset}
                onBackToGames={props.onBackToGames}
              />
            );
          }}
        >
          <props.game.MainMenu onBackToGames={props.onBackToGames} />
        </Errored>
      </GameSetupModeContext>
    </>
  );
}

function useSelectSpaceAction(
  chooseGame: (game: SelectedGameId) => void,
  live: () => boolean
): {
  readonly recentActionKeys: () => readonly string[];
  readonly onSelectAction: (gameId: string, screen: string) => void;
} {
  const rooms = useSpaceOpenRooms();
  const recentActionKeys = createSubscriptionSignal(rooms.recentActions);
  const dispatch = useSpaceRoomDispatch();
  const onSelectAction = (gameId: string, screen: string): void => {
    const key = encodeSpaceActionKey(gameId, screen);
    if (rooms.recentActions.getSnapshot()[0] !== key) {
      rooms.recentActions.touch(key);
    }
    chooseGame(gameId);
    if (live()) {
      dispatch(ShowGameScreen({ screen }));
    }
  };
  return { recentActionKeys, onSelectAction };
}

function useBackToGames(
  shownGame: () => SelectedGameId,
  canSelectGame: () => boolean,
  showList: () => void
): {
  readonly hostChooses: () => boolean;
  readonly onBackToGames: () => void;
} {
  const [hostChooses, setHostChooses] = createSignal(() => {
    shownGame();
    return false;
  });
  const onBackToGames = (): void => {
    if (!canSelectGame()) {
      setHostChooses(true);
      return;
    }
    showList();
  };
  return { hostChooses, onBackToGames };
}

function useGameChooser(spaceId: () => string) {
  const canSelectGame = useSpaceCan(spaceId, PERMISSION.spacesSelectGame);
  const presence = useSpacePresence(spaceId);
  return {
    canSelectGame,
    roleKnown: (): boolean => presence().status !== 'loading',
  };
}

/**
 * The body of `/space/:id`: the game choice ({@link SpaceHomeScreenView})
 * until the host picks a game, then that game's own menu. Wired to the
 * space room's selected game and the registry the composition root provides
 * via {@link GamesRegistryProvider}.
 */
export function GamesMainMenu(props: {
  readonly browse: StoredBrowse;
}): JSX.Element {
  const games = useGamesRegistry();
  const engine = useSyncEngine();
  const origin = createOriginAvailabilitySnapshot();
  const selectedGame = useSpaceRoomSelector(GamesRoomAttr.selected.from);
  const { shownGame, chooseGame, showList, live } = useOfflineGameBrowse(
    selectedGame,
    props.browse
  );
  const { recentActionKeys, onSelectAction } = useSelectSpaceAction(
    chooseGame,
    live
  );
  const sessionUi = useSpaceSessionUi();
  const { canSelectGame, roleKnown } = useGameChooser(() => sessionUi.spaceId);
  const viewerCan = useSpaceViewerCan(() => sessionUi.spaceId);
  const offline = (): boolean =>
    !engine.status().online || origin().phase !== 'available';
  const { hostChooses, onBackToGames } = useBackToGames(
    shownGame,
    canSelectGame,
    showList
  );
  useOpenLinkedGame(games, shownGame, canSelectGame, chooseGame);
  const selectedMenu = createMemo(
    () => games.find((g) => g.id === shownGame()) ?? null
  );
  return (
    <Show
      when={selectedMenu()}
      keyed
      fallback={
        <SpaceHomeScreenView
          games={games}
          can={viewerCan}
          roleKnown={roleKnown()}
          onSelectGame={chooseGame}
          recentActionKeys={recentActionKeys()}
          onSelectAction={onSelectAction}
        />
      }
    >
      {(game) => (
        <SelectedGameMenu
          games={games}
          game={game}
          canSelectGame={canSelectGame()}
          chooseGame={chooseGame}
          hostChooses={hostChooses()}
          offline={offline()}
          onBackToGames={onBackToGames}
        />
      )}
    </Show>
  );
}
