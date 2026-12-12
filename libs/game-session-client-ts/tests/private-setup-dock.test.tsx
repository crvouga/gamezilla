import { afterEach, expect, test } from 'bun:test';
import type { GameSessionScreenViewProps } from '@libs/game-session-client-ts/game-session-screen-view';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { hostSetup, mountFrame, setupProps } from './frame-fixture';

afterEach(cleanup);

function arranging(state: {
  complete: boolean;
  ready?: boolean;
}): GameSessionScreenViewProps {
  const ready = state.ready === true;
  return setupProps({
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
  });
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
test.each([390, 1440] as const)(
  'at %ipx an incomplete setup docks one line and only commands that can be pressed',
  (width) => {
    mountFrame(() => arranging({ complete: false }), width);
    fireEvent.click(screen.getByTestId('game-session-setup-open'));
    expect(docked()).toEqual([
      'game-session-setup-random',
      'game-session-setup-done',
    ]);
    expect(screen.queryByTestId('game-session-ready')).toBeNull();
    expect(dock().textContent).toContain('Your private setup is incomplete.');
    const hint = screen.getByTestId('game-session-setup-hint');
    expect(hint.textContent).toContain('or take a random setup.');
    expect(dock().contains(hint)).toBe(false);
    expect(
      hint.compareDocumentPosition(screen.getByTestId('story-setup-board')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }
);

test('a complete setup docks getting ready as the one filled command', () => {
  mountFrame(() => arranging({ complete: true }));
  fireEvent.click(screen.getByTestId('game-session-setup-open'));
  expect(docked()).toEqual([
    'game-session-ready',
    'game-session-setup-random',
    'game-session-setup-done',
  ]);
  const ready = screen.getByTestId('game-session-ready');
  expect(ready.textContent).toBe("I'm ready");
  expect(ready.dataset['variant']).toBe('solid');
  expect(ready.hasAttribute('disabled')).toBe(false);
  expect(dock().textContent).toContain('Your private setup is complete.');
  expect(screen.getByTestId('game-session-setup-hint').textContent).toBe(
    'You can still move pieces until you are ready.'
  );
});

test('a ready person takes readiness back from the dock', () => {
  mountFrame(() => arranging({ complete: true, ready: true }));
  fireEvent.click(screen.getByTestId('game-session-setup-open'));
  expect(screen.getByTestId('game-session-ready').textContent).toBe(
    "I'm not ready"
  );
  expect(dock().contains(screen.getByTestId('game-session-ready'))).toBe(true);
  expect(screen.getByTestId('game-session-setup-hint').textContent).toBe(
    'It is locked while you are ready.'
  );
});
