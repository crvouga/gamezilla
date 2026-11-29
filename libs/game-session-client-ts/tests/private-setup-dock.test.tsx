import { afterEach, expect, test } from 'bun:test';
import type { GameSessionScreenViewProps } from '@libs/game-session-client-ts/game-session-screen-view';
import { cleanup, screen } from '@solidjs/testing-library';
import { hostSetup, mountFrame, setupProps } from './frame-fixture';

afterEach(cleanup);

/** The person's own private setup, open on its place. */
function arranging(state: {
  complete: boolean;
  ready?: boolean;
}): GameSessionScreenViewProps {
  const ready = state.ready === true;
  return setupProps(
    { screen: 'private-setup' },
    {
      setupBoard: <output data-testid="story-setup-board" />,
      setup: hostSetup({
        privateSetup: { complete: state.complete, locked: ready },
        start: {
          reason: { kind: 'unready', count: 1 },
          hostStarts: false,
          readiness: { ready, blocked: !state.complete },
          canStart: true,
        },
      }),
    }
  );
}

function dock(): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    '[data-component="GameLobbyDock"]'
  );
  if (found === null) throw new Error('The private setup has no dock');
  return found;
}

const docked = (): (string | undefined)[] =>
  Array.from(dock().querySelectorAll<HTMLElement>('button')).map(
    (button) => button.dataset['testid']
  );

// regression: private-setup-dock-covers-placement
// On a 390x844 phone the dock under a private setup was 215px tall: two
// lines of status, a two-line hint, an "I'm ready" that could not be
// pressed and a row of two commands. It left 573px for Battleship's 684px
// of placement tools, so the grid being placed on started under the dock.
// While the setup is incomplete the dock holds one status line and the two
// commands that can be pressed (110px): the hint is read above the board.
test.each([390, 1440] as const)(
  'at %ipx an incomplete setup docks one line and only commands that can be pressed',
  (width) => {
    mountFrame(() => arranging({ complete: false }), width);
    expect(docked()).toEqual([
      'game-session-setup-random',
      'game-session-place-back',
    ]);
    expect(screen.queryByTestId('game-session-ready')).toBeNull();
    expect(dock().textContent).toContain('Your private setup is incomplete.');
    // What getting ready still needs is said once, above the board.
    const hint = screen.getByTestId('game-session-setup-hint');
    expect(hint.textContent).toContain('Then you can get ready.');
    expect(dock().contains(hint)).toBe(false);
    expect(
      hint.compareDocumentPosition(screen.getByTestId('story-setup-board')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }
);

test('a complete setup docks getting ready as the one filled command', () => {
  mountFrame(() => arranging({ complete: true }));
  expect(docked()).toEqual([
    'game-session-ready',
    'game-session-setup-random',
    'game-session-place-back',
  ]);
  const ready = screen.getByTestId('game-session-ready');
  expect(ready.textContent).toBe("I'm ready");
  expect(ready.dataset['variant']).toBe('solid');
  expect((ready as HTMLButtonElement).disabled).toBe(false);
  expect(dock().textContent).toContain('Your private setup is complete.');
  expect(screen.getByTestId('game-session-setup-hint').textContent).toBe(
    'You can still move pieces until you are ready.'
  );
});

test('a ready person takes readiness back from the dock', () => {
  mountFrame(() => arranging({ complete: true, ready: true }));
  expect(screen.getByTestId('game-session-ready').textContent).toBe(
    "I'm not ready"
  );
  expect(dock().contains(screen.getByTestId('game-session-ready'))).toBe(true);
  expect(screen.getByTestId('game-session-setup-hint').textContent).toBe(
    'It is locked while you are ready.'
  );
});
