/** @jsxImportSource @solidjs/web */
/**
 * A speech bubble kept to a fixed height (the coach over a phone's board)
 * cuts longer words short on screen. The whole message opens over what is
 * under the bubble, which never moves.
 */
import { afterEach, expect, test } from 'bun:test';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderUi } from './render';

afterEach(cleanup);

const WRONG_MOVE =
  'That move would leave your pawn on h5 hanging: it can be captured without a recapture.';

/** Give the words the layout a browser reports, then say so. */
function layOut(words: HTMLElement, scrollHeight: number): void {
  Object.defineProperty(words, 'scrollHeight', {
    configurable: true,
    value: scrollHeight,
  });
  words.dispatchEvent(new Event('ui-testing:element-layout'));
  flush();
}

const WHOLE = { name: 'Show the whole message' };

// regression: puzzle-coach-explanation-cut-on-phone — at 390px the coach's
// one fixed line held 24px of a 72px explanation, with no way to the rest.
test('words a fixed-height bubble cuts short can be opened and read in full', () => {
  const [message, setMessage] = createSignal(WRONG_MOVE);
  renderUi(
    () => <SpeakingAvatar message={message()} numberOfLines={1} fixedHeight />,
    { width: 390, height: 844 }
  );
  const words = screen.getByText(WRONG_MOVE);
  expect(words.style.overflow).toBe('hidden');
  expect(screen.queryByRole('button', WHOLE)).toBeNull();
  layOut(words, 72);

  const open = screen.getByRole('button', WHOLE);
  expect(open).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(open);
  flush();

  // The same live region now shows every word.
  expect(screen.getByText(WRONG_MOVE)).toBe(words);
  expect(words.style.overflow).not.toBe('hidden');
  expect(words.getAttribute('style') ?? '').not.toContain('line-clamp');
  const shut = screen.getByRole('button', { name: 'Show less of the message' });
  expect(shut).toHaveAttribute('aria-expanded', 'true');
  // It opens over what is under the bubble: the bubble keeps its place.
  expect(words.parentElement?.className).toContain('absolute');

  // New words start cut again.
  setMessage('The arrow shows the solution move.');
  flush();
  expect(words.style.overflow).toBe('hidden');
  expect(words.parentElement?.className).not.toContain('absolute');
});

test('words that fit a fixed-height bubble offer nothing to open', () => {
  renderUi(
    () => <SpeakingAvatar message="Your move." numberOfLines={1} fixedHeight />,
    { width: 390, height: 844 }
  );
  layOut(screen.getByText('Your move.'), 24);
  expect(screen.queryByRole('button')).toBeNull();
});

test('a bubble that grows with its words needs nothing to open', () => {
  renderUi(() => <SpeakingAvatar message={WRONG_MOVE} numberOfLines={1} />, {
    width: 390,
    height: 844,
  });
  const words = screen.getByText(WRONG_MOVE);
  layOut(words, 72);
  expect(words.style.overflow).not.toBe('hidden');
  expect(screen.queryByRole('button')).toBeNull();
});
