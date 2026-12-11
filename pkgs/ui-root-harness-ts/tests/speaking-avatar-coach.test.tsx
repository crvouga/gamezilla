import { expect, test } from 'bun:test';
import { CoachVoiceProvider } from '@pkgs/ui-root-client-ts/coach-voice';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { fireEvent, screen } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { renderUi } from './render';

test('a voice mounted above speaks; a greeting waits to be asked', () => {
  const enabled: boolean[] = [];
  renderUi(() => (
    <CoachVoiceProvider
      value={(args) => ({
        isLoading: () => false,
        isSpeaking: () => {
          enabled.push(args().enabled);
          return false;
        },
      })}
    >
      <SpeakingAvatar message="Welcome back" speak="tap" />
    </CoachVoiceProvider>
  ));
  expect(enabled.at(-1)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Hear coach' }));
  flush();
  expect(enabled.at(-1)).toBe(true);
  expect(
    screen.getByRole('button', { name: 'Stop coach' })
  ).toBeInTheDocument();
});
