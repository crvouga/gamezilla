import { expect, test } from 'bun:test';
import { ProfileMatchLeaderboardView } from '@libs/game-matchmaking-client-ts/profile-match-leaderboard-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, screen, within } from '@solidjs/testing-library';

test('shared places show ties, your own row as You, and more players on request', () => {
  const entries = [
    { person: 'sasha', rank: 1, wins: 1, games: 3 },
    { person: 'taylor', rank: 1, wins: 1, games: 3 },
    { person: 'avery', rank: 3, wins: 0, games: 4 },
    { person: 'casey', rank: 3, wins: 0, games: 3 },
  ];
  const view = renderWithI18n(() => (
    <ProfileMatchLeaderboardView
      state={{ kind: 'ready', notice: null, values: { entries, games: [] } }}
      name={(person) => person}
      myId="avery"
      onRetry={() => undefined}
    />
  ));
  const assertStanding = (player: string, expected: readonly string[]) => {
    const row = within(view.getByTestId(`profile-standing-${player}`));
    for (const value of expected) expect(row.getByText(value)).toBeDefined();
  };
  expect(view.getAllByRole('listitem')).toHaveLength(3);
  assertStanding('sasha', ['#1', 'sasha', '3 matches', '1 win']);
  assertStanding('taylor', ['#1', 'taylor', '3 matches', '1 win']);
  assertStanding('avery', ['#3', 'You', '4 matches', '0 wins']);
  view.getByRole('button', { name: 'Show more players' }).click();
  assertStanding('casey', ['#3', 'casey', '3 matches', '0 wins']);
  expect(view.getAllByRole('listitem')).toHaveLength(4);
  expect(view.queryByRole('button')).toBeNull();
  view.unmount();
});

test('choosing a game ranks its own results, then All games restores the shared place', () => {
  const standing = (person: string, rank: number, wins: number) => ({
    person,
    rank,
    wins,
    games: 1,
  });
  const boards = {
    entries: [standing('alex', 1, 1), standing('sam', 1, 1)],
    games: [
      {
        id: 'game-a',
        name: 'Chess',
        entries: [standing('alex', 1, 1), standing('sam', 2, 0)],
      },
      {
        id: 'game-b',
        name: 'Connect Four',
        entries: [standing('sam', 1, 1), standing('alex', 2, 0)],
      },
    ],
  };
  const time = createHarnessClock();
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <ProfileMatchLeaderboardView
            state={{ kind: 'ready', notice: null, values: boards }}
            myId="alex"
            name={(person) => person}
            onRetry={() => undefined}
          />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  const choose = (game: string) => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Choose leaderboard game' })
    );
    fireEvent.click(screen.getByRole('option', { name: game }));
  };
  const rank = (person: string) =>
    within(view.getByTestId(`profile-standing-${person}`)).getByText(/^#\d+$/)
      .textContent;
  expect([rank('alex'), rank('sam')]).toEqual(['#1', '#1']);
  choose('Chess');
  expect([rank('alex'), rank('sam')]).toEqual(['#1', '#2']);
  choose('Connect Four');
  expect([rank('alex'), rank('sam')]).toEqual(['#2', '#1']);
  choose('All games');
  expect([rank('alex'), rank('sam')]).toEqual(['#1', '#1']);
  view.unmount();
});
