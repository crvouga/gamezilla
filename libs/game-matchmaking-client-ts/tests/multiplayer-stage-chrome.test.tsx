import { afterEach, expect, test } from 'bun:test';
import { cleanup, screen } from '@solidjs/testing-library';
import { FINISHED, mountScreen } from './matchmaking-screen-fixture';

afterEach(cleanup);

const WIDTHS = [390, 1440];

const YOU = {
  avatar: <span data-testid="you-avatar" />,
  name: <span data-testid="you-name">River</span>,
};

test('an untimed game has no clock row and no fake clock', () => {
  const { container } = mountScreen({
    stage: 'idle',
    props: { find: { players: 2, timed: false, timeControl: '5+0' } },
  });
  expect(screen.queryByTestId('multiplayer-open-time-control')).toBeNull();
  expect(screen.queryByTestId('multiplayer-time-control-choice')).toBeNull();
  expect(screen.getByTestId('multiplayer-find-clock').textContent).toBe(
    'Untimed'
  );
  expect(container.querySelector('[data-component="GameClock"]')).toBeNull();
});

test('the inline clocks mark the chosen control pressed and no other', () => {
  mountScreen({
    stage: 'idle',
    props: { find: { players: 2, timed: true, timeControl: '3+2' } },
  });
  const pressed = [
    ...document.querySelectorAll('[data-testid^="multiplayer-time-control-"]'),
  ].filter((button) => button.getAttribute('aria-pressed') === 'true');
  expect(pressed.map((button) => button.getAttribute('data-testid'))).toEqual([
    'multiplayer-time-control-3-2',
  ]);
});

test('a search is a state on the board place, over the person and their clock, with Stop in the dock', () => {
  for (const width of WIDTHS) {
    const { container } = mountScreen({
      stage: 'searching',
      width,
      props: {
        you: YOU,
        search: {
          players: 2,
          gameName: 'Chess',
          motif: 'checkered',
          timeControl: '5+3',
          seconds: 9,
        },
      },
    });
    const stage = container.querySelector('[data-component="GameSearchStage"]');
    expect(stage?.querySelector('h2')?.textContent).toBe('Searching…');
    expect(screen.getByTestId('multiplayer-waiting').textContent).toContain(
      'Looking for a 5+3 Chess opponent.'
    );
    expect(screen.getByTestId('multiplayer-waiting-seconds').textContent).toBe(
      '9'
    );
    const seat = screen.getByTestId('multiplayer-search-seat');
    expect(stage?.contains(seat)).toBe(true);
    expect(seat.contains(screen.getByTestId('you-name'))).toBe(true);
    expect(screen.getByTestId('multiplayer-waiting-clock').textContent).toBe(
      '5 min + 3 sec'
    );
    expect(
      container.querySelector('[data-component="GameModeCard"]')?.textContent
    ).not.toContain('5 min');
    const dock = container.querySelector('[data-component="GameLobbyDock"]');
    expect(dock?.contains(screen.getByTestId('multiplayer-stop'))).toBe(true);
    cleanup();
  }
});

test('an untimed search says untimed once and shows no clock on the seat', () => {
  const { container } = mountScreen({
    stage: 'searching',
    props: {
      you: YOU,
      search: {
        players: 2,
        gameName: 'Chess',
        motif: 'checkered',
        timeControl: null,
        seconds: 1,
      },
    },
  });
  expect(screen.queryByTestId('multiplayer-waiting-clock')).toBeNull();
  expect(
    container.querySelector('[data-component="GameModeCard"]')?.textContent
  ).toContain('Untimed');
});

test('offline, the search holds still: a still mark, its words, and Stop held back', () => {
  const { container } = mountScreen({
    stage: 'searching',
    props: { you: YOU, online: false },
  });
  expect(
    container.querySelector('[data-component="GameSearchStage"] h2')
      ?.textContent
  ).toBe("You're offline");
  expect(screen.getByTestId('multiplayer-waiting-offline')).toBeTruthy();
  expect(screen.getByTestId('multiplayer-stop').hasAttribute('disabled')).toBe(
    true
  );
});

// regression: multiplayer-result-covers-confirmation
// regression: matched-game-choices-menu-sections
test('resigning only asks, and the confirmation outlives the game ending under it', () => {
  const view = mountScreen({ stage: 'playing' });
  screen.getByTestId('multiplayer-open-commands').click();
  screen.getByTestId('multiplayer-resign').click();
  expect(view.props().commands.ask).toHaveBeenCalledWith('resign');
  expect(view.props().onConfirm).not.toHaveBeenCalled();
  view.set({ confirming: 'resign' });
  const confirm = screen.getByTestId('multiplayer-confirm');
  view.set({ game: FINISHED });
  view.setStage('finished');
  expect(screen.getByTestId('multiplayer-confirm')).toBe(confirm);
  expect(screen.queryByTestId('game-result-close')).toBeNull();
  view.set({ confirming: null });
  expect(screen.getByTestId('game-result-close')).toBeTruthy();
});
