import { afterEach, describe, expect, test } from 'bun:test';
import type { SavedPreference } from '@libs/game-menu-client-ts/game-preferences-device';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { PongBoard } from '@libs/pong-client-ts/pong-board';
import { pongGameClient } from '@libs/pong-client-ts/pong-game-client';
import {
  courtNames,
  dragSensitivity,
  reachedTarget,
  serveBanner,
} from '@libs/pong-client-ts/pong-preferences';
import { pongSettings } from '@libs/pong-client-ts/pong-settings';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import { initialPongState } from '@libs/pong-shared-ts/pong-state';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { renderOnDevice } from './render';

afterEach(cleanup);

const HYDRATION_TURNS = 100;

async function settled(): Promise<void> {
  for (let turn = 0; turn < HYDRATION_TURNS; turn += 1) await Promise.resolve();
}

async function court(
  saved: readonly SavedPreference[],
  position = pongPositionCodec.encode(initialPongState(pongConfig(), () => 0))
) {
  const inputs: unknown[] = [];
  const view = renderOnDevice(
    () => (
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <PongBoard
          position={position}
          orientation="white"
          interactive={true}
          sound={false}
          syncKey={0}
          testId="pong"
          setup={null}
          hand={null}
          committed={[]}
          commitment={null}
          onAction={() => {
            throw new Error('Pong cannot emit a discrete move');
          }}
          seats={[
            { side: 'white', look: { color: 1 }, name: 'Ada' },
            { side: 'black', look: { color: 2 }, name: 'Bo' },
          ]}
          simulation={{
            paused: false,
            stale: false,
            sides: ['white'],
            onInput: (side, input) => inputs.push([side, input]),
            onRelease: () => {},
          }}
        />
      </ThemeProvider>
    ),
    saved
  );
  await settled();
  flush();
  return { ...view, inputs };
}

function drag(view: { getByRole: (role: string) => HTMLElement }, y: number) {
  const element = view.getByRole('application');
  element.setPointerCapture = () => undefined;
  element.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  fireEvent.pointerDown(element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: 100,
    clientY: y,
  });
}

describe('the settings of Pong', () => {
  test('are declared on the client in two small groups, over the family id', () => {
    expect(pongGameClient.id).toBe('pong');
    expect(() => assertGameSettings('pong', pongSettings)).not.toThrow();
    expect(pongSettings.rows.map((row) => row.key)).toEqual([
      'controls',
      'court',
    ]);
    expect(String(dragSensitivity.storageKey)).toBe(
      'ui.prefs/game-pong-drag-sensitivity'
    );
    expect(String(serveBanner.storageKey)).toBe(
      'ui.prefs/game-pong-serve-banner'
    );
    expect(String(courtNames.storageKey)).toBe(
      'ui.prefs/game-pong-court-names'
    );
  });

  test('keep every game as it plays today until a person changes one', () => {
    expect(dragSensitivity.default).toBe('normal');
    expect(serveBanner.default).toBe('full');
    expect(courtNames.default).toBe(true);
    expect(reachedTarget(0.2, 'normal')).toBe(0.2);
  });
});

describe('drag sensitivity', () => {
  test('widens how far a drag moves the paddle about the middle, and stays on the court', () => {
    expect(reachedTarget(0.5, 'high')).toBe(0.5);
    expect(reachedTarget(0.75, 'high')).toBeCloseTo(0.825);
    expect(reachedTarget(0.75, 'highest')).toBeCloseTo(0.9);
    expect(reachedTarget(0.95, 'highest')).toBe(1);
    expect(reachedTarget(0.05, 'highest')).toBe(0);
  });

  test('sends the drag as it is at normal sensitivity', async () => {
    const view = await court([]);
    drag(view, 300);
    expect(view.inputs).toEqual([['white', { kind: 'target', target: 0.75 }]]);
  });

  test('sends a further target for the same drag at a higher sensitivity', async () => {
    const view = await court([[dragSensitivity, 'highest']]);
    drag(view, 300);
    expect(view.inputs).toEqual([
      ['white', { kind: 'target', target: expect.closeTo(0.9) }],
    ]);
  });
});

describe('the serve banner', () => {
  test('says who scored, the match point and the count by default', async () => {
    const state = initialPongState(pongConfig(), () => 0);
    const scored = pongPositionCodec.encode({
      ...state,
      score: { left: 1, right: 2 },
      feedback: { ...state.feedback, points: 3 },
      targetScore: 3,
      servingToward: 'left' as const,
    });
    const view = await court([], scored);
    expect(view.getByRole('status').textContent).toBe(
      'Bo scored\nMatch point\nServe in 3'
    );
  });

  test('says only the count when set to count only', async () => {
    const state = initialPongState(pongConfig(), () => 0);
    const scored = pongPositionCodec.encode({
      ...state,
      score: { left: 1, right: 2 },
      feedback: { ...state.feedback, points: 3 },
      targetScore: 3,
      servingToward: 'left' as const,
    });
    const view = await court([[serveBanner, 'count']], scored);
    expect(view.getByRole('status').textContent).toBe('Serve in 3');
  });

  test('leaves the court clear between points when hidden, but not once the match ends', async () => {
    const view = await court([[serveBanner, 'off']]);
    expect(view.queryByRole('status')).toBeNull();
    const state = initialPongState(pongConfig(), () => 0);
    const done = await court(
      [[serveBanner, 'off']],
      pongPositionCodec.encode({
        ...state,
        phase: 'completed',
        winner: 'left',
        countdown: 0,
        score: { left: 3, right: 1 },
        feedback: { ...state.feedback, points: 4 },
        targetScore: 3,
      })
    );
    expect(done.getByRole('status').textContent).toBe('Final score 3–1');
  });
});

describe('names on the court', () => {
  test('name each side beside the score by default', async () => {
    const view = await court([]);
    expect(view.getByTestId('pong-scoreboard').textContent).toContain('You');
    expect(view.getByTestId('pong-scoreboard').textContent).toContain('Bo');
  });

  test('leave only the points when turned off', async () => {
    const view = await court([[courtNames, false]]);
    const scoreboard = view.getByTestId('pong-scoreboard');
    expect(scoreboard.textContent).not.toContain('You');
    expect(scoreboard.textContent).not.toContain('Bo');
    expect(view.getByTestId('pong-court-score-first').textContent).toBe('0');
  });
});
