import { afterEach, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import { useOtherGame } from '@libs/game-session-client-ts/game-session-other-game';
import type { GameSessionPlace } from '@libs/game-session-client-ts/game-session-places';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  GameChoicesName,
  SpacesNavProvider,
  useSpacesNavTitle,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { frameProps, mountFrame, setupProps } from './frame-fixture';

afterEach(cleanup);

const WHY = 'game-session-other-game';

function session(id: string, status: GameSession['status']): GameSession {
  return {
    ...newGameSession({ id, creator: 'alice', position: 'initial' }),
    status,
  };
}

/** The space's bar: the showing screen's own title, else the opened game. */
function Bar(): JSX.Element {
  const title = useSpacesNavTitle();
  return <output data-testid="bar">{title() ?? 'Chess'}</output>;
}

/** A game session screen opened from Chess, showing `current`. */
function Opened(props: {
  readonly current: GameSession | null;
  readonly other: boolean;
}): JSX.Element {
  const other = useOtherGame(
    { current: () => props.current, otherGame: () => props.other },
    () => (props.current === null ? undefined : 'Connect Four')
  );
  return (
    <>
      {other.title()}
      {other.notice()}
    </>
  );
}

function mount(first: GameSession | null, other: boolean) {
  const [current, setCurrent] = createSignal(first);
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider>
        <SpacesNavProvider>
          <GameChoicesName name="Chess">
            <Opened current={current()} other={other} />
          </GameChoicesName>
          <Bar />
        </SpacesNavProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return {
    show: (next: GameSession | null): void => {
      setCurrent(next);
      flush();
    },
    bar: () => screen.getByTestId('bar').textContent,
    why: () => screen.queryByTestId(WHY)?.textContent ?? null,
  };
}

// regression: game-session-named-by-opened-game
test('a game of another game names the bar and says why until it ends', () => {
  const view = mount(session('one', 'configuring'), true);
  expect(view.bar()).toBe('Connect Four');
  expect(view.why()).toBe(
    'A game of Connect Four is still being set up in this space. It has to be finished or cancelled before a game of Chess can start.'
  );
  view.show(session('one', 'active'));
  expect(view.why()).toBe(
    'A game of Connect Four is still under way in this space. It has to be finished or cancelled before a game of Chess can start.'
  );
  // Its result is still Connect Four's; nothing is left to finish or cancel.
  view.show(session('one', 'completed'));
  expect(view.bar()).toBe('Connect Four');
  expect(view.why()).toBeNull();
});

test('the reason is put away once, and said again for the next such game', () => {
  const view = mount(session('one', 'configuring'), true);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  flush();
  expect(view.why()).toBeNull();
  view.show(session('one', 'active'));
  expect(view.why()).toBeNull();
  expect(view.bar()).toBe('Connect Four');
  view.show(session('two', 'configuring'));
  expect(view.why()).not.toBeNull();
});

test('the opened game’s own game session leaves the bar and the screen as they are', () => {
  const view = mount(session('one', 'configuring'), false);
  expect(view.bar()).toBe('Chess');
  expect(view.why()).toBeNull();
});

test('the reason has a place on the lobby of either kind of game, with the Cancel game it speaks of', () => {
  const why = () => ({ otherGame: <output data-testid="why" /> });
  for (const mode of ['vs-human', 'vs-bot'] as const) {
    mountFrame(() => setupProps({ screen: 'setup' }, why()), 390, mode);
    expect(screen.queryByTestId('why')).not.toBeNull();
    expect(
      screen.queryByTestId(
        mode === 'vs-bot' ? 'play-bots-cancel' : 'game-session-cancel'
      )
    ).not.toBeNull();
    cleanup();
  }
});

/** A game of another game under way, with the reason as the screen says it. */
function mountPlayed(
  mode: 'vs-human' | 'vs-bot',
  place: GameSessionPlace
): void {
  const other = useOtherGame(
    { current: () => session('one', 'active'), otherGame: () => true },
    () => 'Connect Four'
  );
  mountFrame(
    () =>
      frameProps({
        place,
        play: { ...FRAME_NO_PLAY, canResign: true, canCancel: true },
        otherGame: other.notice(),
      }),
    390,
    mode
  );
}

// regression: other-game-reason-covers-board
test('while the game is played the reason never lies over the board: it waits in the game menu, with one way to put it away', () => {
  for (const mode of ['vs-human', 'vs-bot'] as const) {
    mountPlayed(mode, { screen: 'stage' });
    // The space's bar names the game; nothing is drawn on the board for it.
    expect(screen.queryByTestId(WHY)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    cleanup();
    mountPlayed(mode, { screen: 'commands' });
    const menu = document.querySelector(
      '[data-screen="game-session-stage-menu"]'
    );
    const why = screen.getByTestId(WHY);
    expect(menu?.contains(why)).toBe(true);
    expect(why.closest('[data-game-fixed="true"]')).toBeNull();
    expect(why.textContent).toContain('still under way');
    // Beside the commands that finish or cancel it.
    expect(screen.queryByTestId('game-session-resign')).not.toBeNull();
    expect(screen.queryByTestId('game-session-cancel')).not.toBeNull();
    const notice = why.closest('[data-component="Notice"]');
    expect(notice?.querySelectorAll('button')).toHaveLength(1);
    cleanup();
  }
});
