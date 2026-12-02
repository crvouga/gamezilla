// @io-wall-ok clock
import { expect, spyOn, test } from 'bun:test';
import meta, { LiveRally } from '@libs/pong-client-ts/pong-board-view.stories';
import { loadAllAvatarStyles } from '@libs/profile-shared-ts/dicebear-styles';
import { i18n } from '@lingui/core';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';

// Replaces the animation frame and clock so the test drives each frame itself.
function manualFrames(): {
  readonly frame: (time: number) => void;
  readonly restore: () => void;
} {
  let nextFrame: FrameRequestCallback | undefined;
  const request = spyOn(globalThis, 'requestAnimationFrame').mockImplementation(
    (callback) => {
      nextFrame = callback;
      return 1;
    }
  );
  const clock = spyOn(performance, 'now').mockReturnValue(0);
  return {
    frame: (time: number) => {
      if (!nextFrame) throw new Error('The Pong rally stopped');
      nextFrame(time);
      flush();
    },
    restore: () => {
      clock.mockRestore();
      request.mockRestore();
    },
  };
}

function rallyElements(view: ReturnType<typeof renderWithI18n>) {
  return {
    court: view.getByRole('application', { name: 'Pong court' }),
    ball: view.getByTestId('game-session-board-ball'),
    paddle: view.getByTestId('game-session-board-first-paddle'),
    near: view.getByTestId('game-session-white'),
    far: view.getByTestId('game-session-black'),
    courtScore: view.getByTestId('game-session-board-court-score-first'),
    portraits: () =>
      ['white', 'black'].map((side) =>
        view.getByTestId(`game-session-${side}`).querySelector('img')
      ),
  };
}

type Rally = ReturnType<typeof rallyElements>;

function scoreText(rally: Rally): (string | null)[] {
  return [rally.near.textContent, rally.far.textContent];
}

// Advances frames until either side's score text changes, or the time runs out.
function playToScore(
  rally: Rally,
  frame: (time: number) => void,
  initialScores: (string | null)[]
): void {
  for (let time = 240; time <= 10_040; time += 200) {
    frame(time);
    if (scoreText(rally).some((text, side) => text !== initialScores[side]))
      break;
  }
}

function playUntilPoint(layout: { width: number; height: number }): void {
  const frames = manualFrames();
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={layout}>
      {LiveRally.render(meta.args, { parameters: meta.parameters })}
    </ThemeProvider>
  ));
  const format = spyOn(i18n, '_');
  try {
    const rally = rallyElements(view);
    const beforePoint = rally.portraits();
    expect(beforePoint.every((image) => image !== null)).toBe(true);
    expect(rally.courtScore.textContent).toBe('0');
    const initialScores = scoreText(rally);
    fireEvent.keyDown(rally.court, { key: 'ArrowDown' });
    frames.frame(20);
    const before = [
      rally.ball.getAttribute('cx'),
      rally.paddle.getAttribute('y'),
    ];
    format.mockClear();
    frames.frame(40);
    expect(rally.ball.getAttribute('cx')).not.toBe(before[0]);
    expect(rally.paddle.getAttribute('y')).not.toBe(before[1]);
    expect(scoreText(rally)).toEqual(initialScores);
    expect(format.mock.calls).toHaveLength(0);
    fireEvent.keyUp(rally.court, { key: 'ArrowDown' });
    playToScore(rally, frames.frame, initialScores);
    expect(scoreText(rally)).not.toEqual(initialScores);
    expect(rally.courtScore.textContent).toBe('1');
    expect(
      rally.portraits().every((image, side) => image === beforePoint[side])
    ).toBe(true);
    expect(view.getByTestId('game-session-board-status').textContent).toContain(
      'scored'
    );
  } finally {
    view.unmount();
    format.mockRestore();
    frames.restore();
  }
}

// regression: pong-live-rally-rebuilds-table-on-ball-motion
// regression: pong-rally-rebuilds-controls-and-avatar
test.each([
  { width: 390, height: 844 },
  { width: 844, height: 390 },
])(
  'a live rally at $width by $height moves the paddle and updates the score in place',
  async (layout) => {
    await loadAllAvatarStyles();
    playUntilPoint(layout);
  }
);
