import { expect, test } from 'bun:test';
import type { PollHarness } from '@libs/harness-ts/actor-ui';
import type { HarnessActor } from '@libs/harness-ts/harness';
import { playPongPoint } from '@libs/pong-harness-ts/pong-actions';
import type { PongPlayNode, PongPlayUi } from '@libs/pong-harness-ts/pong-view';

function courtWhoseFinalPointLandsMidGuide(): PongPlayUi {
  let finished = false;
  const attributes: Record<string, Record<string, string>> = {
    'game-session-board-ball': {
      'data-ball-size': '20',
      'data-ball-x': '500',
      'data-ball-y': '300',
    },
    'game-session-board-drawing': { viewBox: '0 0 1000 600' },
    'game-session-board-first-paddle': { x: '20', width: '10' },
    'game-session-board-second-paddle': { x: '970', width: '10' },
  };
  const texts = (): Record<string, string> => ({
    'game-session-board-status': finished ? 'Left wins' : 'Playing',
    'game-session-board-score-left': `Left ${finished ? 2 : 1}`,
    'game-session-board-score-right': 'Right 0',
    'game-session-board-target': 'First to 2',
  });
  const node = (id: string): PongPlayNode => ({
    expect: { visible: () => Promise.resolve() },
    text: () => Promise.resolve(texts()[id] ?? ''),
    attribute: (name: string) =>
      Promise.resolve(
        id === 'game-session-board-status'
          ? name === 'data-stage'
            ? finished
              ? 'finished'
              : 'playing'
            : name === 'data-winner' && finished
              ? 'left'
              : null
          : (attributes[id]?.[name] ?? null)
      ),
    input: () => {
      if (!id.endsWith('-control')) return Promise.resolve();
      finished = true;
      return Promise.reject(
        new Error(
          `node ${id} input: Timed out after 5000ms waiting for testId("${id}") wait "visible"`
        )
      );
    },
  });
  return { get: node };
}

function virtualPollingSession(): PollHarness {
  const clock = {
    now: () => 0,
    advance: () => undefined,
    set: () => undefined,
    reset: () => undefined,
  };
  const timers = {
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined,
  };
  return {
    actors: new Map<string, HarnessActor>(),
    session: {
      scheduler: { virtual: true, clock, starvedAdvances: () => 0 },
      ports: { timers },
      advanceTime: () => Promise.resolve(),
      waitForIdle: () => Promise.resolve(),
    },
  };
}

// regression: pong-final-point-removes-paddle-controls
test('the final point taking the paddle controls away is that point, not a failure', async () => {
  await expect(
    playPongPoint(
      virtualPollingSession(),
      courtWhoseFinalPointLandsMidGuide(),
      'left'
    )
  ).resolves.toBeUndefined();
});
