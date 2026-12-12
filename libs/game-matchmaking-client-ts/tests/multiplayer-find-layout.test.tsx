import { afterEach, expect, test } from 'bun:test';
import { cleanup, screen } from '@solidjs/testing-library';
import { mountScreen } from './matchmaking-screen-fixture';

afterEach(cleanup);

const WIDTHS = [390, 1440];

test('a game with clock choices shows every clock inline, the chosen one pressed', () => {
  mountScreen({
    stage: 'idle',
    props: { find: { players: 2, timed: true, timeControl: '5+0' } },
  });
  expect(
    screen
      .getByTestId('multiplayer-time-control-5-0')
      .getAttribute('aria-pressed')
  ).toBe('true');
  screen.getByTestId('multiplayer-time-control-10-0').click();
  expect(
    screen
      .getByTestId('multiplayer-time-control-10-0')
      .getAttribute('aria-pressed')
  ).toBe('true');
  expect(screen.getByTestId('multiplayer-find-rated').textContent).toBe(
    'Rated'
  );
  // regression: matchmaking-clock-said-twice
  expect(screen.queryByTestId('multiplayer-find-clock')).toBeNull();
  expect(
    screen.getByTestId('multiplayer-find-conditions').textContent
  ).not.toContain('10 min');
});

// regression: matchmaking-intro-wordy
// regression: match-conditions-unlike-game-chips
// regression: match-chips-look-pressable
// regression: matchmaking-board-preview-dominates
// regression: matchmaking-card-too-wide
test('what is played opens the screen as one compact card, and the one command is docked', () => {
  for (const width of WIDTHS) {
    const view = mountScreen({
      stage: 'idle',
      width,
      props: { goal: 'Four in a row wins.' },
    });
    const conditions = screen.getByTestId('multiplayer-find-conditions');
    expect(conditions.getAttribute('data-component')).toBe('GameModeCard');
    expect(conditions.querySelector('[data-component="Badge"]')).toBeNull();
    expect(conditions.querySelector('button')).toBeNull();
    expect(conditions.querySelector('dl')).toBeNull();
    expect(conditions.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(conditions.querySelector('h1')?.textContent).toBe('Connect Four');
    expect(conditions.textContent).toContain('Ranked match\u00a0· Rated');
    expect(conditions.textContent).toContain('Four in a row wins.');
    expect(screen.getByTestId('multiplayer-find-clock').textContent).toBe(
      'Untimed'
    );
    expect(view.container.querySelectorAll('h1')).toHaveLength(1);
    const dock = view.container.querySelector(
      '[data-component="GameLobbyDock"]'
    );
    const find = screen.getByTestId('multiplayer-find');
    expect(dock?.contains(find)).toBe(true);
    expect(dock?.textContent).toBe('Find an opponent');
    expect(find.getAttribute('data-size')).toBe('lg');
    expect(screen.queryByText('Find someone to play with.')).toBeNull();
    expect(screen.queryByText('This search finds')).toBeNull();
    const note = screen.getByTestId('multiplayer-find-space');
    expect(dock?.contains(note)).toBe(false);
    expect(note.textContent).toContain('opens in this space');
    expect(note.textContent).toContain('everyone can watch');
    cleanup();
  }
});

// regression: matchmaking-phone-drops-guide
// regression: matchmaking-guide-dominates
// regression: matchmaking-guide-nested-card
// regression: matchmaking-card-lonely
test('the guide is inline on every size: three points, no disclosure', () => {
  for (const width of WIDTHS) {
    const view = mountScreen({ stage: 'idle', width });
    expect(screen.queryByTestId('multiplayer-guide-toggle')).toBeNull();
    expect(view.container.querySelector('[aria-expanded]')).toBeNull();
    const points = [
      ...screen
        .getByTestId('multiplayer-guide')
        .querySelectorAll('[data-component="MenuRow"]'),
    ].map((point) => point.textContent);
    expect(points).toEqual([
      'Every match is ratedWin, lose or draw, your rating moves once.',
      'Stop whenever you likeA search waits until you stop it or are matched.',
      "Only people you can playNever someone you've blocked, or who blocked you.",
    ]);
    expect(
      screen.getByTestId('multiplayer-guide').querySelector('button')
    ).toBeNull();
    cleanup();
  }
});

// regression: provisional-rating-reads-as-error
// regression: provisional-rating-said-three-ways
test('a provisional rating keeps its "?" quietly, explained once under it', () => {
  mountScreen({ stage: 'idle' });
  const value = screen.getByTestId('multiplayer-rating-game-value');
  expect(value.textContent).toBe('1512?');
  const mark = [...value.querySelectorAll('span')].find(
    (span) => span.textContent === '?'
  );
  expect(mark?.className).toContain('text-text-secondary');
  expect(
    screen.queryByTestId('multiplayer-rating-game-provisional')
  ).toBeNull();
  const row = screen.getByTestId('multiplayer-rating-game');
  expect(row.querySelector('[data-component="Badge"]')).toBeNull();
  expect(
    screen.getByTestId('multiplayer-rating-game-settles').textContent
  ).toBe('the “?” goes once your rating settles');
});

// regression: provisional-rating-loud
test('a provisional rating has no tag and no bar, and a settled one no "?"', () => {
  const view = mountScreen({ stage: 'idle' });
  const row = screen.getByTestId('multiplayer-rating-game');
  expect(row.querySelector('[data-component="ProgressBar"]')).toBeNull();
  expect(screen.getByTestId('multiplayer-rating-game-games').textContent).toBe(
    '7 of 12 rated games'
  );
  view.set({ ratings: [{ pool: 'game', rating: 1688, games: 240 }] });
  expect(screen.getByTestId('multiplayer-rating-game-value').textContent).toBe(
    '1688'
  );
  expect(screen.getByTestId('multiplayer-rating-game-games').textContent).toBe(
    '240 rated games'
  );
  expect(screen.queryByTestId('multiplayer-rating-game-settles')).toBeNull();
});

// regression: matchmaking-first-visit-reads-as-error
test('a first visit says quietly there is no game here yet, above the search it offers', () => {
  const view = mountScreen({
    stage: 'idle',
    props: {
      find: { players: 2, timed: false, timeControl: '5+0', fresh: true },
    },
  });
  const told = screen.getByTestId('multiplayer-unavailable');
  expect(told.textContent).toBe(
    'No ranked game here yet. Your first search starts one.'
  );
  expect(told.closest('[data-component="Notice"]')).toBeNull();
  expect(told.querySelector('[role="status"]')).not.toBeNull();
  expect(
    told.compareDocumentPosition(screen.getByTestId('multiplayer-find')) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  view.set({ find: { players: 2, timed: false, timeControl: '5+0' } });
  expect(screen.queryByTestId('multiplayer-unavailable')).toBeNull();
});

test('a bigger game says how many players it finds, and names its command so', () => {
  mountScreen({
    stage: 'idle',
    props: { find: { players: 4, timed: false, timeControl: '5+0' } },
  });
  expect(
    screen.getByText(
      'A game needs 4 players including you. Find 3 other players.'
    )
  ).toBeTruthy();
  expect(screen.getByTestId('multiplayer-find').textContent).toContain(
    'Find players'
  );
});

// regression: chess-shows-another-games-search
test('Chess identifies the existing Connect Four search and offers Stop', () => {
  mountScreen({
    stage: 'searching',
    props: {
      title: 'Chess',
      goal: 'Checkmate the other king to win.',
      search: {
        players: 2,
        gameName: 'Connect Four',
        motif: 'discs',
        timeControl: '10+5',
        seconds: 3244197,
      },
    },
  });
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
    'Connect Four'
  );
  expect(screen.getByRole('timer').textContent).toContain('37 days');
  expect(screen.queryByText('Checkmate the other king to win.')).toBeNull();
  expect(screen.getByTestId('multiplayer-stop').textContent).toContain('Stop');
});

// regression: matchmaking-columns-lopsided
// regression: matchmaking-columns-equal-weight
// regression: matchmaking-search-stretched-legal-columns
// regression: matchmaking-column-off-the-page-edge
test('the search is one lobby column in reading order, with no column beside it', () => {
  for (const width of WIDTHS) {
    const { container } = mountScreen({ stage: 'idle', width });
    expect(
      container.querySelectorAll('[data-component="GameLobbyScreen"]')
    ).toHaveLength(1);
    expect(
      container.querySelector('[data-component="GameSetupPanel"]')
    ).toBeNull();
    expect(container.querySelector('[data-component="GameLayout"]')).toBeNull();
    const card = screen.getByTestId('multiplayer-find-conditions');
    const ratings = screen
      .getByTestId('multiplayer-rating-game')
      .closest('[data-component="MenuSection"]');
    const guide = screen.getByTestId('multiplayer-guide');
    expect(ratings?.parentElement).toBe(card.parentElement);
    expect(guide.parentElement).toBe(card.parentElement);
    cleanup();
  }
});

// regression: matchmaking-rating-focal-point
test('the rating is a row under the search, never what the screen leads with', () => {
  const { container } = mountScreen({ stage: 'idle' });
  const card = screen.getByTestId('multiplayer-find-conditions');
  const rating = screen.getByTestId('multiplayer-rating-game-value');
  expect(card.contains(rating)).toBe(false);
  expect(rating.closest('[data-component="MenuRow"]')).not.toBeNull();
  expect(
    card.compareDocumentPosition(rating) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  const filled = [
    ...container.querySelectorAll('button[data-variant="solid"]'),
  ].map((button) => button.getAttribute('data-testid'));
  expect(filled).toEqual(['multiplayer-find']);
});
