import { describe, expect, test } from 'bun:test';
import {
  frameHeadline,
  frameHeadlineText,
  frameStandingRows,
} from '@libs/game-session-client-ts/game-frame-headline';
import { useDeviceBoardProps } from '@libs/game-session-client-ts/game-frame-play';
import {
  gameSessionDrawReason,
  gameSessionWinner,
} from '@libs/game-session-client-ts/game-frame-result';
import { FrameWatchingView } from '@libs/game-session-client-ts/game-frame-status-view';
import {
  frameTable,
  sameTable,
} from '@libs/game-session-client-ts/game-frame-table';
import { seatedPeople } from '@libs/game-session-client-ts/game-frame-watchers';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { GameStandings } from '@pkgs/game-ui-client-ts/game-result';
import { SpaceSessionStatusProvider } from '@pkgs/space-ui-client-ts/space-shell';
import {
  standingsByScore,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

const NAMES: Readonly<Record<GameSide, string>> = {
  white: 'Erin',
  black: 'Sam',
  red: 'Robin',
  blue: 'Kai',
};
const nameOf = (side: GameSide): string => NAMES[side];

function themed(ui: () => JSX.Element) {
  return renderWithI18n(() => <ThemeProvider>{ui()}</ThemeProvider>);
}

test('handoff locks mounted boards and previously bound real-time callbacks', () => {
  const [locked, setLocked] = createSignal(false);
  const events: string[] = [];
  let board: ReturnType<typeof useDeviceBoardProps> | undefined;
  function Board() {
    board = useDeviceBoardProps({
      testId: 'game',
      position: '',
      interactive: true,
      syncKey: 0,
      orientation: 'white',
      viewer: 'white',
      seats: [],
      setup: null,
      hand: null,
      committed: [],
      commitment: null,
      onAction: (move) => events.push(move),
      simulation: {
        sides: ['white'],
        paused: false,
        stale: false,
        claim: () => events.push('claim'),
        onInput: () => events.push('input'),
        onRelease: () => {},
      },
    });
    return null;
  }
  themed(() => (
    <SpaceSessionStatusProvider readOnly={locked()} content={null}>
      <Board />
    </SpaceSessionStatusProvider>
  ));
  if (!board) throw new Error('Board did not mount');
  const controls = board.simulation;
  expect(board.interactive).toBe(true);
  setLocked(true);
  flush();
  expect(board.interactive).toBe(false);
  expect(board.simulation?.sides).toEqual([]);
  expect(board.simulation?.claim).toBeUndefined();
  controls?.onInput('white', {});
  controls?.claim?.();
  board.onAction('move');
  expect(events).toEqual([]);
  setLocked(false);
  flush();
  board.onAction('move');
  board.simulation?.onInput('white', {});
  expect(events).toEqual(['move', 'input']);
});

describe('the table around the board', () => {
  test('one other seat is a strip, two or more a rail, a solo table none', () => {
    expect(frameTable(['white', 'black'], 'white').shape).toBe('strip');
    expect(frameTable(['white', 'black', 'red'], 'white').shape).toBe('rail');
    expect(frameTable(GAME_SIDES, 'red').shape).toBe('rail');
    expect(frameTable(['white'], 'white')).toEqual({
      near: null,
      others: [],
      shape: 'none',
    });
  });

  test('the near strip is the viewer own seat, every other seat is above', () => {
    expect(frameTable(GAME_SIDES, 'red')).toEqual({
      near: 'red',
      others: ['white', 'black', 'blue'],
      shape: 'rail',
    });
    expect(frameTable(['white', 'black'], 'black').others).toEqual(['white']);
  });

  test('a table seating everyone in the same places is the same table', () => {
    expect(
      sameTable(frameTable(GAME_SIDES, 'red'), frameTable(GAME_SIDES, 'red'))
    ).toBe(true);
    expect(
      sameTable(frameTable(GAME_SIDES, 'red'), frameTable(GAME_SIDES, null))
    ).toBe(false);
  });

  test('a watcher has no own seat: the first side sits nearest', () => {
    expect(frameTable(['white', 'black'], null)).toEqual({
      near: 'white',
      others: ['black'],
      shape: 'strip',
    });
    expect(frameTable(GAME_SIDES, null).others).toEqual([
      'black',
      'red',
      'blue',
    ]);
  });
});

function activeGame(): GameSession {
  return {
    ...newGameSession({ id: 'g', creator: 'alice', position: 'position' }),
    status: 'active',
  };
}

describe('watching a game', () => {
  test('someone without a seat in a game under way is told they are watching', () => {
    themed(() => <FrameWatchingView phase="active" viewerSide={null} />);
    expect(screen.getByText("You're watching")).toBeInTheDocument();
  });

  test('a player, or a game not under way, shows no watching footer', () => {
    const view = themed(() => (
      <>
        <FrameWatchingView phase="active" viewerSide="white" />
        <FrameWatchingView phase="configuring" viewerSide={null} />
      </>
    ));
    expect(view.container.textContent).toBe('');
  });

  test('the people seated at the game never count as watching', () => {
    const game: GameSession = {
      ...activeGame(),
      black: { kind: 'person', person: 'bob' },
    };
    expect([...seatedPeople(game)].sort()).toEqual(['alice', 'bob']);
    expect(
      seatedPeople({ ...game, black: { kind: 'bot', person: '' } })
    ).toEqual(new Set(['alice']));
  });
});

const twoSeats = ['white', 'black'] as const;
const headlineText = (
  standings: Parameters<typeof frameHeadline>[0],
  viewer: GameSide | null
) => frameHeadlineText(frameHeadline(standings, viewer), nameOf, 'en');

describe('the game-over headline', () => {
  test('a seated winner reads "You won", a seated loser of two "You lost"', () => {
    const standings = standingsFromWinner('black', twoSeats);
    expect(headlineText(standings, 'black')).toBe('You won');
    expect(headlineText(standings, 'white')).toBe('You lost');
  });

  test('a watcher reads who won, by name', () => {
    expect(headlineText(standingsFromWinner('white', twoSeats), null)).toBe(
      'Erin won'
    );
    expect(
      headlineText(standingsFromWinner(['white', 'red'], GAME_SIDES), null)
    ).toBe('Erin and Robin won');
  });

  test('a draw is a draw for everyone', () => {
    const standings = standingsFromWinner('draw', twoSeats);
    expect(headlineText(standings, 'white')).toBe('The game was drawn');
    expect(headlineText(standings, null)).toBe('The game was drawn');
  });
});

describe('the game-over headline', () => {
  test('a seated player placed third at a scored table', () => {
    const scores: Readonly<Record<GameSide, number>> = {
      white: 40,
      black: 12,
      red: 30,
      blue: 55,
    };
    const standings = standingsByScore({
      winner: 'black',
      sides: GAME_SIDES,
      score: (side) => scores[side],
      best: 'lowest',
    });
    expect(headlineText(standings, 'white')).toBe('You came 3rd');
  });

  test('the result follows the stored outcome', () => {
    const over = { ...activeGame(), status: 'completed' as const };
    expect(gameSessionWinner({ ...over, outcome: 'draw' })).toBe('draw');
    expect(
      gameSessionWinner({ ...over, outcome: 'black wins by resignation' })
    ).toBe('black');
    expect(gameSessionWinner(activeGame())).toBeNull();
  });

  test('a rules draw names the rule the final position shows', () => {
    const drawn = {
      ...activeGame(),
      status: 'completed' as const,
      outcome: 'draw' as const,
    };
    const named = {
      rulesDrawDescription: (position: string) =>
        position === 'position' ? 'The board filled up.' : undefined,
    };
    expect(gameSessionDrawReason(drawn, named)).toBe('The board filled up.');
    expect(gameSessionDrawReason({ ...drawn, fen: 'other' }, named)).toBe(
      "Drawn by the game's own rules."
    );
    expect(gameSessionDrawReason(drawn)).toBe("Drawn by the game's own rules.");
    expect(
      gameSessionDrawReason({ ...drawn, outcomeReason: 'agreement' }, named)
    ).toBe('Drawn by agreement.');
    expect(gameSessionDrawReason(activeGame(), named)).toBeNull();
  });
});

describe('the standings', () => {
  test('first place first, the viewer marked, each with its score', () => {
    const scores: Readonly<Record<GameSide, number>> = {
      white: 40,
      black: 12,
      red: 30,
      blue: 55,
    };
    const rows = frameStandingRows(
      standingsByScore({
        winner: 'black',
        sides: GAME_SIDES,
        score: (side) => scores[side],
        best: 'lowest',
      }),
      'red',
      nameOf
    );
    expect(rows.map((row) => [row.name, row.place, row.score])).toEqual([
      ['Sam', 1, '12'],
      ['Robin', 2, '30'],
      ['Erin', 3, '40'],
      ['Kai', 4, '55'],
    ]);
    themed(() => (
      <GameStandings aria-label="Standings" scoreLabel="Score" rows={rows} />
    ));
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-testid'))).toEqual([
      'game-session-standing-black',
      'game-session-standing-red',
      'game-session-standing-white',
      'game-session-standing-blue',
    ]);
    expect(items[1]).toHaveAttribute('aria-current', 'true');
  });
});
