import { expect, test } from 'bun:test';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush, untrack } from 'solid-js';
import { renderUi } from './render';

// regression: avatar-loading-hides-observation
test('speech loading retains complete words in the same live region through context changes and mute', () => {
  const [text, setText] = createSignal(
    'That move would leave your knight on d2 hanging: it can be captured without a recapture.'
  );
  const [context, setContext] = createSignal('first');
  const [loading, setLoading] = createSignal(true);
  const enabled: boolean[] = [];
  renderUi(
    () => (
      <SurfaceStackProvider>
        <SpeakingAvatar
          message={text()}
          contextKey={context()}
          speaker={(args) => ({
            isLoading: loading,
            isSpeaking: () => {
              enabled.push(args().enabled);
              return false;
            },
          })}
        />
      </SurfaceStackProvider>
    ),
    { width: 320, height: 640 }
  );
  const region = screen.getByText(untrack(text));
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region.getAttribute('style')).not.toContain('line-clamp');
  expect(region.style.overflow).not.toBe('hidden');
  setText('Checkmate! You found a valid finish.');
  flush();
  setContext('second');
  flush();
  setLoading(false);
  flush();
  expect(screen.getByText(untrack(text))).toBe(region);
  fireEvent.click(screen.getByRole('button', { name: 'Coach settings' }));
  expect(enabled.at(-1)).toBe(false);
  expect(screen.getByText(untrack(text))).toBe(region);
});
