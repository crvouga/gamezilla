/** @jsxImportSource @solidjs/web */
/**
 * Loading puzzle catalogues for every game that offers a file: a choice of
 * game, then each game's own loader. Two test-only games stand in for any.
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  CatalogueGamesScreenView,
  type CatalogueGamesScreenViewProps,
} from '@libs/game-puzzle-client-ts/catalogue-games-screen-view';
import type { CatalogueLoadCopy } from '@libs/game-puzzle-client-ts/catalogue-load-client';
import {
  type CatalogueGameClient,
  catalogueGamePath,
  createPuzzleCatalogueClient,
} from '@libs/game-puzzle-client-ts/puzzle-catalogue-client';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type {
  PuzzleCatalogueSource,
  PuzzlesCapability,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';

afterEach(cleanup);

/** A test-only game `id`, whose puzzles load from a file when `file` is set. */
function game(id: string, file: boolean) {
  const rules: GameRules = {
    id,
    recognizes: (position) => position.startsWith(`${id}:`),
    initial: () => `${id}:start`,
    play: () => null,
    replay: () => `${id}:start`,
    legal: () => [],
    canWin: () => true,
    moves: () => [],
  };
  const source: PuzzleCatalogueSource = {
    key: `${id}-file`,
    name: `${id} file`,
    acceptsHeader: () => true,
    read: () => null,
  };
  const puzzles: PuzzlesCapability = {
    namespace: `${id}/`,
    content: { validate: () => ({ ok: true }) },
    marks: (_position, action) => ({ from: null, to: action }),
    isCell: () => true,
    ...(file ? { source } : {}),
  };
  return { rules, capabilities: { puzzles } };
}

function copy(id: string): CatalogueLoadCopy {
  return {
    title: () => `Load ${id} puzzles`,
    subtitle: () => `Upload a missing ${id} file, then load its puzzles.`,
    sourceName: `${id} file`,
    fileLabel: () => `${id} file`,
    fileAccept: '.csv',
    fileHint: () => 'Choose a .csv file.',
  };
}

const client = (id: string): CatalogueGameClient => ({
  id,
  puzzles: { catalogue: copy(id) },
});

function catalogue(
  games: readonly ReturnType<typeof game>[],
  clients: readonly CatalogueGameClient[]
) {
  return createPuzzleCatalogueClient({
    path: '/admin/puzzles',
    administration: '/admin',
    turnGames: createTurnGames(games),
    clients,
  });
}

describe('every game whose puzzles load from a file gets a loader', () => {
  test('two games each have their own loader page beside the choice of game', () => {
    const routes = catalogue(
      [game('pile', true), game('lanterns', true)],
      [client('pile'), client('lanterns')]
    ).routes;
    expect(routes?.map((route) => route.path)).toEqual([
      '/admin/puzzles',
      '/admin/puzzles/pile',
      '/admin/puzzles/lanterns',
    ]);
    // Every page downloads only when it is opened.
    for (const route of routes ?? [])
      expect(route.component).toHaveProperty('preload');
  });

  test('a game without a file, or without words for its loader, is not offered', () => {
    const routes = catalogue(
      [game('pile', true), game('lanterns', true), game('marbles', false)],
      [client('pile'), client('marbles')]
    ).routes;
    expect(routes?.map((route) => route.path)).toEqual([
      '/admin/puzzles',
      '/admin/puzzles/pile',
    ]);
  });

  test('with no game to offer only the choice of game remains', () => {
    expect(
      catalogue([game('marbles', false)], [client('marbles')]).routes?.map(
        (route) => route.path
      )
    ).toEqual(['/admin/puzzles']);
  });

  test("a game's loader page lies under the choice of game", () => {
    expect(catalogueGamePath('/admin/puzzles', 'lanterns')).toBe(
      '/admin/puzzles/lanterns'
    );
  });
});

const GAMES: CatalogueGamesScreenViewProps['games'] = [
  { id: 'pile', title: 'Load pile puzzles', caption: 'Pile file' },
  { id: 'lanterns', title: 'Load lanterns puzzles', caption: 'Lanterns file' },
];

function choice(props: Partial<CatalogueGamesScreenViewProps> = {}) {
  const onOpen = mock((_gameId: string) => undefined);
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <CatalogueGamesScreenView
            administration="/admin"
            games={GAMES}
            onOpen={onOpen}
            {...props}
          />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return onOpen;
}

describe('the choice of game', () => {
  test("lists every game and opens the chosen one's loader", () => {
    const onOpen = choice();
    expect(screen.getByText('Load pile puzzles')).toBeDefined();
    expect(screen.getByText('Load lanterns puzzles')).toBeDefined();
    fireEvent.click(screen.getByTestId('catalogue-game-lanterns'));
    expect(onOpen).toHaveBeenCalledWith('lanterns');
    expect(screen.queryByTestId('catalogue-games-empty')).toBeNull();
  });

  test('says so when no game loads puzzles from a file', () => {
    choice({ games: [] });
    expect(screen.getByTestId('catalogue-games-empty')).toBeDefined();
    expect(screen.queryByTestId('catalogue-game-pile')).toBeNull();
  });

  test('a person who may not load puzzles sees why, and no game', () => {
    choice({
      denial: {
        icon: KeyRoundIcon,
        title: 'Only the puzzle team can load puzzles',
        dataSet: { testid: 'permission-denial', reason: 'not_granted' },
      },
    });
    expect(screen.getByTestId('permission-denial')).toBeDefined();
    expect(screen.queryByTestId('catalogue-game-pile')).toBeNull();
  });
});
