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
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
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
};

export type SpaceHomeScreenViewProps = {
  readonly games: readonly SpaceHomeGame[];
  /** The host picks the game; guests see what the host can pick. */
  readonly canSelectGame: boolean;
  readonly onSelectGame: (gameId: string) => void;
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
  const chrome = useSpaceScreenChrome();
  const people = createMemo(() => spaceHomePeople(chrome.people));
  const games = createMemo(() => spaceLauncherGames(props.games));
  return (
    <>
      <ClaimSpaceShell />
      <SpaceStageTemplate
        spaceName={chrome.spaceName}
        title={chrome.spaceName}
        role={chrome.role}
        onBack={chrome.onBack}
        backLabel={chrome.backLabel}
        onMembers={chrome.onMembers}
        onSettings={chrome.onSettings}
        onMinimize={chrome.onMinimize}
        onLeave={chrome.onLeave}
        onStop={chrome.onStop}
        onPersonAction={chrome.onPersonAction}
        personCapabilities={chrome.personCapabilities}
        notice={<SpaceScreenNotice />}
        testIds={chrome.testIds}
      >
        <SpaceOffer />
        <SpaceLauncher
          role={props.canSelectGame ? 'host' : 'guest'}
          hostName={chrome.hostName}
          present={Math.max(1, people().length)}
          games={games()}
          onChoose={(key) => props.onSelectGame(key)}
          testIds={{
            status: props.canSelectGame
              ? undefined
              : Handles.spaceHostChoosesGame,
          }}
        />
      </SpaceStageTemplate>
    </>
  );
}
