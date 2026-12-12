import type { GameClientAction } from '@libs/spaces-shared-ts/game';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  GAME_TILE_MOTIFS,
  type GameTileMotif,
} from '@pkgs/game-ui-client-ts/game-tile';
import {
  SpaceLauncher,
  type SpaceLauncherGame,
} from '@pkgs/space-ui-client-ts/space-launcher';
import { SpaceStageTemplate } from '@pkgs/space-ui-client-ts/space-stage-template';
import type { SpacePerson } from '@pkgs/space-ui-client-ts/space-types';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import {
  SPACE_QUICK_ACTIONS_TEST_ID,
  SPACE_RECENT_ACTIONS_TEST_ID,
  spaceQuickActions,
  spaceRecentActions,
  useSpaceActionCopy,
} from './space-home-actions';
import { SpaceOffer } from './space-offer-context';
import { SpaceScreenNotice, useSpaceScreenChrome } from './space-screen-chrome';
import { ClaimSpaceShell } from './space-shell-claim';

export type SpaceHomeGame = {
  readonly id: string;
  readonly title: string;
  readonly players?: number | undefined;
  readonly bots: boolean;
  readonly motif: string;
  readonly family?: string | undefined;
  readonly mode?: { readonly game: string } | undefined;
  readonly actions?: readonly GameClientAction[] | undefined;
};

export type SpaceHomeScreenViewProps = {
  readonly games: readonly SpaceHomeGame[];
  /** The host picks the game; guests see what the host can pick. */
  readonly canSelectGame: boolean;
  /**
   * `false` while it is not yet known whether this person hosts: the games
   * wait, so a host's first press is never taken as a guest's.
   */
  readonly roleKnown?: boolean | undefined;
  readonly onSelectGame: (gameId: string) => void;
  readonly recentActionKeys?: readonly string[] | undefined;
  readonly onSelectAction?:
    | ((gameId: string, screen: string) => void)
    | undefined;
};

function tileMotif(game: SpaceHomeGame): GameTileMotif {
  const motif = GAME_TILE_MOTIFS.find((each) => each === game.motif);
  if (motif === undefined)
    throw new Error(`${game.id}: "${game.motif}" is not a game tile motif`);
  return motif;
}

export function spaceLauncherGames(
  games: readonly SpaceHomeGame[]
): readonly SpaceLauncherGame[] {
  const families = Map.groupBy(games, (game) => game.family ?? game.id);
  return [...families].map(([family, modes]) => {
    const opens =
      modes.find((mode) => mode.id === family) ?? present(modes[0], 'modes[0]');
    const counts = [...new Set(modes.map((mode) => mode.players ?? 1))].sort(
      (a, b) => a - b
    );
    return {
      key: opens.id,
      name: opens.mode?.game ?? opens.title,
      motif: tileMotif(opens),
      players: { counts, bots: modes.some((mode) => mode.bots) },
      testId: Handles.gameMenu(opens.id),
    };
  });
}

export function spaceHomePeople(
  people: readonly SpacePerson[]
): readonly SpacePerson[] {
  return people.map((person) => ({
    ...person,
    status: person.status ?? (person.host === true ? 'choosing' : 'watching'),
  }));
}

function useSpaceHomeModel(props: SpaceHomeScreenViewProps) {
  const chrome = useSpaceScreenChrome();
  const actionCopy = useSpaceActionCopy();
  const people = createMemo(() => spaceHomePeople(chrome.people));
  const presentCount = createMemo(() => Math.max(1, people().length));
  const games = createMemo(() => spaceLauncherGames(props.games));
  const quickActions = createMemo(() =>
    props.canSelectGame
      ? spaceQuickActions(props.games, presentCount(), actionCopy)
      : []
  );
  const recentActions = createMemo(() =>
    props.canSelectGame
      ? spaceRecentActions(
          props.games,
          props.recentActionKeys ?? [],
          actionCopy
        )
      : []
  );
  const onAction = (action: {
    readonly gameKey: string;
    readonly screen: string;
  }): void => {
    if (props.onSelectAction !== undefined) {
      props.onSelectAction(action.gameKey, action.screen);
      return;
    }
    props.onSelectGame(action.gameKey);
  };
  return { chrome, presentCount, games, quickActions, recentActions, onAction };
}

/**
 * `/space/:id` while no game is chosen: the space's stage template with
 * the game launcher as its page, as `Templates/Space/SpaceLauncher` in the catalogue. The
 * host picks a game; a guest sees the same games and that the host is
 * choosing. Everything the space supplies comes from
 * `useSpaceScreenChrome`; `GamesMainMenu` wires the games and the choice.
 */
export function SpaceHomeScreenView(
  props: SpaceHomeScreenViewProps
): JSX.Element {
  const model = useSpaceHomeModel(props);
  return (
    <>
      <ClaimSpaceShell />
      <SpaceStageTemplate
        spaceName={model.chrome.spaceName}
        title={model.chrome.spaceName}
        role={model.chrome.role}
        onBack={model.chrome.onBack}
        backLabel={model.chrome.backLabel}
        backDisabled={model.chrome.backDisabled}
        onMembers={model.chrome.onMembers}
        onActivity={model.chrome.onActivity}
        activity={model.chrome.activity}
        onSettings={model.chrome.onSettings}
        onMinimize={model.chrome.onMinimize}
        onLeave={model.chrome.onLeave}
        onStop={model.chrome.onStop}
        onPersonAction={model.chrome.onPersonAction}
        personCapabilities={model.chrome.personCapabilities}
        notice={<SpaceScreenNotice />}
        testIds={model.chrome.testIds}
      >
        <Show
          when={props.roleKnown !== false}
          fallback={<LoadingState dataSet={{ testid: Handles.spaceLoading }} />}
        >
          <SpaceOffer />
          <SpaceLauncher
            role={props.canSelectGame ? 'host' : 'guest'}
            hostName={model.chrome.hostName}
            present={model.presentCount()}
            games={model.games()}
            quickActions={model.quickActions()}
            recentActions={model.recentActions()}
            onChoose={(key) => props.onSelectGame(key)}
            onAction={model.onAction}
            testIds={{
              status: props.canSelectGame
                ? undefined
                : Handles.spaceHostChoosesGame,
              quickActions: SPACE_QUICK_ACTIONS_TEST_ID,
              recentActions: SPACE_RECENT_ACTIONS_TEST_ID,
            }}
          />
        </Show>
      </SpaceStageTemplate>
    </>
  );
}
