import { afterEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { frameProps, mountFrame, record } from './frame-fixture';

afterEach(cleanup);

for (const mode of ['vs-human', 'vs-bot'] as const) {
  test(`${mode} keeps Moves open and read-only at End`, () => {
    const [ply, seek] = createSignal(2);
    const [reviewing, setReviewing] = createSignal(false);
    mountFrame(
      () =>
        frameProps({
          record: record(['4', '4'], { displayedPly: ply() }),
          onSeek: seek,
          onReviewing: setReviewing,
          onReturnLive: () => seek(2),
        }),
      390,
      mode
    );
    fireEvent.click(screen.getByTestId('game-session-review-move-1'));
    expect(ply()).toBe(1);
    fireEvent.click(screen.getByTestId('game-session-review-live'));
    expect(ply()).toBe(2);
    expect(reviewing()).toBe(true);
    fireEvent.click(screen.getByTestId('game-session-back-to-live'));
    expect(reviewing()).toBe(false);
  });
}
