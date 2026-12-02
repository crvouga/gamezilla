import { describe, expect, test } from 'bun:test';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  AudioPlaybackProvider,
  SoundEngineProvider,
  SoundsPreferenceProvider,
  useSoundsPreference,
} from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { recordAudioPlayback } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, render, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import { UiCueSoundProvider } from '../src/ui-cue-sound-provider';
import { UI_SOUND_THEME } from '../src/ui-sound-theme';

function Controls(): JSX.Element {
  const cue = useUiCue();
  const preference = useSoundsPreference();
  return (
    <>
      <button type="button" onClick={() => cue('press-primary')}>
        press
      </button>
      <button type="button" onClick={() => preference.setMuted(true)}>
        mute
      </button>
      <button type="button" onClick={() => preference.setMasterVolume(0)}>
        silence
      </button>
      <button type="button" onClick={() => preference.setMasterVolume(0.4)}>
        quieter
      </button>
    </>
  );
}

function mountTheme() {
  const audio = recordAudioPlayback(createInMemoryAudioPlaybackPort());
  const { clock, timers } = createHarnessClock();
  render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <AudioPlaybackProvider value={audio}>
        <SoundsPreferenceProvider>
          <SoundEngineProvider>
            <UiCueSoundProvider>
              <Controls />
            </UiCueSoundProvider>
          </SoundEngineProvider>
        </SoundsPreferenceProvider>
      </AudioPlaybackProvider>
    </ClockProvider>
  ));
  flush();
  return { audio, clock };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  flush();
}

function playerOf(
  audio: ReturnType<typeof recordAudioPlayback>,
  source: string
) {
  return audio
    .players()
    .filter((player) => audio.getSource(player) === source)
    .at(-1);
}

const PRIMARY = soundAssetUrls[UI_SOUND_THEME['press-primary']];

describe('UiCueSoundProvider', () => {
  test('a cue plays the theme sound through the sound engine', async () => {
    const { audio } = mountTheme();
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).toContain(PRIMARY);
  });

  test('a muted app plays nothing', async () => {
    const { audio } = mountTheme();
    fireEvent.click(screen.getByRole('button', { name: 'mute' }));
    flush();
    const before = audio.playedSources().length;
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).toHaveLength(before);
    expect(audio.playedSources()).not.toContain(PRIMARY);
  });

  test('a volume of zero plays nothing', async () => {
    const { audio } = mountTheme();
    fireEvent.click(screen.getByRole('button', { name: 'silence' }));
    flush();
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).not.toContain(PRIMARY);
  });

  test('a chosen volume sets how loud the sound plays', async () => {
    const { audio, clock } = mountTheme();
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    const loudest = playerOf(audio, PRIMARY)?.volume ?? 0;
    fireEvent.click(screen.getByRole('button', { name: 'quieter' }));
    flush();
    clock.advance(1000);
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    const quieter = playerOf(audio, PRIMARY)?.volume ?? 0;
    expect(loudest).toBeGreaterThan(0);
    expect(quieter).toBeCloseTo(loudest * 0.4, 5);
  });

  test('a quick second press of the same cue is dropped', async () => {
    const { audio, clock } = mountTheme();
    const press = screen.getByRole('button', { name: 'press' });
    fireEvent.click(press);
    fireEvent.click(press);
    await settle();
    expect(audio.playedSources().filter((s) => s === PRIMARY)).toHaveLength(1);
    clock.advance(1000);
    fireEvent.click(press);
    await settle();
    expect(audio.playedSources().filter((s) => s === PRIMARY)).toHaveLength(2);
  });
});
