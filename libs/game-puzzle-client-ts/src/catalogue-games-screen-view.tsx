import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { PuzzleArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import { For, Match, Switch } from 'solid-js';

/** A game whose puzzles load from a file, as the choice of game lists it. */
export type CatalogueGameEntry = {
  /** The game's id: its loader's page and the row's test id. */
  readonly id: string;
  /** The game's loader, by name ("Load chess puzzles"). */
  readonly title: JSX.Element;
  /** One line under it, in the game's words. */
  readonly caption: JSX.Element;
};

export type CatalogueGamesScreenViewProps = {
  readonly administration: Href;
  /** Every game whose puzzles load from a file, in registration order. */
  readonly games: readonly CatalogueGameEntry[];
  /** Why this person may not load puzzles; absent when they may. */
  readonly denial?: DenialView | undefined;
  readonly onOpen: (gameId: string) => void;
};

/**
 * The choice of game for loading puzzle catalogues, under Administration:
 * one row per game whose puzzles load from a file, each opening that game's
 * loader. With no such game it says so; a person who may not load puzzles
 * sees why instead.
 */
export function CatalogueGamesScreenView(
  props: CatalogueGamesScreenViewProps
): JSX.Element {
  return (
    <MenuScreen
      screenId="catalogue-games"
      breadcrumbs={[
        { name: <Trans>Administration</Trans>, href: props.administration },
        { name: <Trans>Puzzle catalogues</Trans> },
      ]}
    >
      <Switch>
        <Match when={props.denial} keyed>
          {(denial) => <DenialSurfaceView denial={denial} />}
        </Match>
        <Match when={props.games.length === 0}>
          <EmptyState
            title={<Trans>No game loads puzzles from a file</Trans>}
            body={
              <Trans>
                A game that offers a puzzle file appears here, ready to load.
              </Trans>
            }
            dataSet={{ testid: 'catalogue-games-empty' }}
          />
        </Match>
        <Match when={props.games.length > 0}>
          <MenuSection title={<Trans>Choose a game</Trans>}>
            <For each={props.games}>
              {(game) => (
                <MenuRow
                  leading={<PuzzleArt />}
                  title={game.title}
                  caption={game.caption}
                  onClick={() => props.onOpen(game.id)}
                  dataSet={{ testid: `catalogue-game-${game.id}` }}
                />
              )}
            </For>
          </MenuSection>
        </Match>
      </Switch>
    </MenuScreen>
  );
}
