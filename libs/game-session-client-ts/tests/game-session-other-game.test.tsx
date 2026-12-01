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

function Bar(): JSX.Element {
  const title = useSpacesNavTitle();
  return <output data-testid="bar">{title() ?? 'Chess'}</output>;
}

function Opened(props: {
  readonly current: GameSession | null;
  readonly other: boolean;
  readonly elsewhere?: GameSession | null;
}): JSX.Element {
  const other = useOtherGame(
    {
      current: () => props.current,
      otherGame: () => props.other,
      elsewhere: () => props.elsewhere ?? null,
    },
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

test('the reason has a place on the entry of either kind of game, before any game', () => {
  for (const mode of ['vs-human', 'vs-bot'] as const) {
    mountFrame(
      () =>
        frameProps({
          phase: 'none',
          place: { screen: 'home' },
          status: null,
          viewerSide: null,
          play: FRAME_NO_PLAY,
          record: null,
          canCreate: true,
          otherGame: <output data-testid="why" />,
        }),
      390,
      mode
    );
    expect(screen.queryByTestId('why')).not.toBeNull();
    cleanup();
  }
});

function mountPlayed(
  mode: 'vs-human' | 'vs-bot',
  place: GameSessionPlace
): void {
  const other = useOtherGame(
    {
      current: () => session('one', 'active'),
      otherGame: () => true,
      elsewhere: () => null,
    },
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
    expect(screen.queryByTestId('game-session-resign')).not.toBeNull();
    expect(screen.queryByTestId('game-session-cancel')).not.toBeNull();
    const notice = why.closest('[data-component="Notice"]');
    expect(notice?.querySelectorAll('button')).toHaveLength(1);
    cleanup();
  }
});

function mountElsewhere(elsewhere: GameSession | null) {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider>
        <SpacesNavProvider>
          <GameChoicesName name="Chess">
            <Opened current={null} other={false} elsewhere={elsewhere} />
          </GameChoicesName>
        </SpacesNavProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return () => screen.queryByTestId('game-session-elsewhere')?.textContent;
}

// regression: play-friends-setup-leaks-into-bots
test('a table of the other kind that is still being set up is named, not shown, on this kind of game', () => {
  const friends = {
    ...session('one', 'configuring'),
    mode: 'vs-human' as const,
  };
  const bots = { ...session('two', 'configuring'), mode: 'vs-bot' as const };
  expect(mountElsewhere(friends)()).toBe(
    'A table for playing a friend is still being set up in this space. It has to be finished or cancelled before a bot game can start.'
  );
  cleanup();
  expect(mountElsewhere(bots)()).toBe(
    'A bot game is still being set up in this space. It has to be finished or cancelled before a table for friends can open.'
  );
  cleanup();
  expect(mountElsewhere(null)()).toBeUndefined();
});
