import { afterEach, expect, test } from 'bun:test';
import { PongBoard } from '@libs/pong-client-ts/pong-board';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import { initialPongState } from '@libs/pong-shared-ts/pong-state';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type AppRouter,
  StaticAppRouterProvider,
} from '@pkgs/ui-root-client-ts/app-router';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderOnDevice } from './render';

afterEach(cleanup);

function asInput(element: HTMLElement): HTMLInputElement {
  if (!(element instanceof HTMLInputElement))
    throw new Error('Expected the paddle slider to be an input element');
  return element;
}

function board(
  sides: readonly GameSide[],
  testId = 'pong',
  router?: AppRouter
) {
  const [paused, setPaused] = createSignal(false);
  const [position, setPosition] = createSignal(
    pongPositionCodec.encode(initialPongState(pongConfig(), () => 0))
  );
  const inputs: unknown[] = [];
  const court = () => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <PongBoard
        position={position()}
        orientation="white"
        interactive={true}
        sound={false}
        syncKey={0}
        testId={testId}
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => {
          throw new Error('Pong cannot emit a discrete move');
        }}
        simulation={{
          paused: paused(),
          stale: false,
          sides,
          onInput: (side, input) => inputs.push([side, input]),
          onRelease: () => {},
        }}
      />
    </ThemeProvider>
  );
  const view = renderOnDevice(() =>
    router === undefined ? (
      court()
    ) : (
      <StaticAppRouterProvider router={router}>
        {court()}
      </StaticAppRouterProvider>
    )
  );
  return { ...view, inputs, setPaused, setPosition };
}

test('Pong exposes a labelled court and only the player’s normalized paddle controls', () => {
  const view = board(['black']);
  expect(view.getByRole('application', { name: 'Pong court' })).toBeDefined();
  expect(view.queryByRole('slider', { name: 'Left paddle' })).toBeNull();
  const slider = asInput(
    view.getByRole('slider', {
      name: 'Right paddle',
    })
  );
  fireEvent.input(slider, { target: { value: '750' } });
  expect(view.inputs).toEqual([['black', { kind: 'target', target: 0.75 }]]);
  view.setPaused(true);
  flush();
  expect(slider.disabled).toBe(true);
  expect(view.getByRole('status').textContent).toBe(
    'Paused while a player returns'
  );
});

test('a spectator sees the score without either input control and a malformed position offers a way out', () => {
  // regression: pong-spectator-control-guidance
  const view = board([]);
  expect(view.getByText(/Watching the rally/)).toBeDefined();
  expect(view.queryByText(/Drag up and down/)).toBeNull();
  expect(view.queryAllByRole('slider')).toHaveLength(0);
  expect(view.getByText('Left 0')).toBeDefined();
  expect(view.getByText('Right 0')).toBeDefined();
  view.setPosition('pong:broken');
  flush();
  expect(view.getByRole('alert').textContent).toContain(
    'Return to your spaces'
  );
});

test('leaving the board releases held normalized paddle input', () => {
  const view = board(['white']);
  fireEvent.keyDown(view.getByRole('application'), { key: 'w' });
  view.unmount();
  expect(view.inputs).toEqual([
    ['white', { kind: 'direction', direction: -1 }],
    ['white', { kind: 'direction', direction: 0 }],
  ]);
});

// regression: pong-court-state-and-touch-cues
test('serve and pause remain on court with explicit cues for both touch edges', () => {
  const view = board(['white', 'black']);
  const court = view.getByRole('application');
  expect(court.contains(view.getByRole('status'))).toBe(true);
  expect(view.getByRole('status').textContent).toBe('Serve in 3');
  for (const side of ['first', 'second'])
    expect(view.getByTestId(`pong-${side}-gesture`).textContent).toContain(
      'Drag'
    );
  view.setPaused(true);
  flush();
  expect(court.contains(view.getByRole('status'))).toBe(true);
  expect(view.queryByTestId('pong-first-gesture')).toBeNull();
  view.setPaused(false);
  flush();
  expect(view.getByTestId('pong-first-gesture')).toBeDefined();
  const state = initialPongState(pongConfig(), () => 0);
  view.setPosition(
    pongPositionCodec.encode({
      ...state,
      phase: 'playing',
      countdown: 0,
      ball: { ...state.ball, vx: pongConfig().ballSpeed },
    })
  );
  flush();
  expect(view.queryByRole('status')).toBeNull();
});

// regression: pong-unreadable-recovery-destination
test('literal unreadable story offers the existing Spaces destination', () => {
  const pushed: unknown[] = [];
  const router: AppRouter = {
    push: (href) => pushed.push(href),
    replace: () => undefined,
    back: () => undefined,
    canGoBack: () => false,
  };
  const view = board([], 'pong', router);
  view.setPosition('pong:not-a-position');
  flush();
  const recovery = view.getByRole('button', { name: 'Back to Spaces' });
  expect(view.getByRole('alert').contains(recovery)).toBe(true);
  expect(
    view
      .getByRole('alert')
      .contains(view.getByRole('button', { name: 'Try again' }))
  ).toBe(true);
  fireEvent.click(recovery);
  expect(pushed).toEqual(['/']);
  expect(view.queryByRole('application')).toBeNull();
});

// regression: pong-playing-status-disappears
test('the multiplayer court retains one readable status through the live rally and pause', () => {
  const view = board(['white'], 'multiplayer-board');
  const state = initialPongState(pongConfig(), () => 0);
  view.setPosition(
    pongPositionCodec.encode({
      ...state,
      phase: 'playing',
      countdown: 0,
      ball: { ...state.ball, vx: pongConfig().ballSpeed },
    })
  );
  flush();
  const status = view.getByTestId('multiplayer-board-status');
  expect(status.textContent).toBe('Keep the ball in play.');
  expect(view.getByRole('application').contains(status)).toBe(false);
  expect(view.queryByRole('status')).toBeNull();
  fireEvent.input(view.getByTestId('multiplayer-board-white-control'), {
    target: { value: '750' },
  });
  expect(view.inputs).toEqual([['white', { kind: 'target', target: 0.75 }]]);
  view.setPaused(true);
  flush();
  expect(view.getAllByTestId('multiplayer-board-status')).toHaveLength(1);
  expect(view.getByTestId('multiplayer-board-status').textContent).toBe(
    'Paused while a player returns'
  );
  expect(
    view
      .getByRole('application')
      .contains(view.getByTestId('multiplayer-board-status'))
  ).toBe(true);
});

test('scores and countdown keep their nodes across consecutive points and serves', () => {
  const view = board(['white']);
  const state = initialPongState(pongConfig(), () => 0);
  const banner = view.getByRole('status');
  const digit = view.getByTestId('pong-court-score-first');
  const instruction = view.getByText('Keep the ball in play.');
  for (const points of [1, 2]) {
    const score = { left: points, right: 0 };
    const feedback = { ...state.feedback, points, serves: points };
    view.setPosition(pongPositionCodec.encode({ ...state, score, feedback }));
    flush();
    expect(view.getByRole('status')).toBe(banner);
    expect(instruction.getAttribute('aria-hidden')).toBe('true');
    expect(view.getByTestId('pong-court-score-first')).toBe(digit);
    expect(digit.textContent).toBe(String(points));
    view.setPosition(
      pongPositionCodec.encode({
        ...state,
        score,
        feedback: { ...feedback, serves: points + 1 },
        phase: 'playing',
        countdown: 0,
        ball: { ...state.ball, vx: pongConfig().ballSpeed },
      })
    );
    flush();
    expect(view.queryByRole('status')).toBeNull();
    expect(banner.hidden).toBe(true);
    expect(view.getByTestId('pong-status')).toBe(instruction);
    expect(instruction.getAttribute('aria-hidden')).not.toBe('true');
    expect(view.getAllByTestId('pong-status')).toHaveLength(1);
  }
});

test('the serving player taps the ball or uses space, without launching on drag, multitouch or cancel', () => {
  const view = board(['black']);
  const initial = initialPongState(pongConfig(), () => 0);
  view.setPosition(
    pongPositionCodec.encode({
      ...initial,
      variant: { spin: true, curve: 0, rally: 0, best: 0, scoring: 'classic' },
    })
  );
  flush();
  const court = view.getByRole('application');
  court.setPointerCapture = () => undefined;
  const ball = view.getByRole('button', { name: /Tap to serve/ });
  expect(ball).toHaveAccessibleName(ball.textContent ?? '');
  const point = {
    pointerId: 1,
    pointerType: 'touch',
    clientX: 200,
    clientY: 200,
  };
  fireEvent.pointerDown(ball, point);
  fireEvent.pointerCancel(court, point);
  fireEvent.pointerDown(ball, point);
  fireEvent.pointerMove(court, { ...point, clientY: 230 });
  fireEvent.pointerUp(court, point);
  fireEvent.pointerDown(ball, point);
  fireEvent.pointerDown(ball, { ...point, pointerId: 2 });
  fireEvent.pointerUp(court, point);
  expect(view.inputs).toEqual([]);
  fireEvent.pointerDown(ball, point);
  fireEvent.pointerUp(court, point);
  fireEvent.click(ball, { detail: 1 });
  fireEvent.keyDown(court, { key: ' ' });
  expect(view.inputs).toEqual([
    ['black', { kind: 'serve', point: 0 }],
    ['black', { kind: 'serve', point: 0 }],
  ]);
  view.setPaused(true);
  flush();
  expect(view.queryByRole('button', { name: /Tap to serve/ })).toBeNull();
});
