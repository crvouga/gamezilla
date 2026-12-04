import { describe, expect, test } from 'bun:test';
import { DenialModalView } from '@libs/permissions-client-ts/denial-modal-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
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
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { HouseIcon, SearchIcon } from '@pkgs/ui-root-client-ts/icons';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import { ThemeProvider, useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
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

function mountTheme(content: () => JSX.Element = Controls) {
  const audio = recordAudioPlayback(createInMemoryAudioPlaybackPort());
  const { clock, timers } = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <AudioPlaybackProvider value={audio}>
        <SoundsPreferenceProvider>
          <SoundEngineProvider>
            <UiCueSoundProvider>
              <ThemeProvider fixedLayout={{ width: 1024, height: 768 }}>
                <SurfaceStackProvider>{content()}</SurfaceStackProvider>
              </ThemeProvider>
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
const FORWARD = soundAssetUrls[UI_SOUND_THEME.forward];
const TAB = soundAssetUrls[UI_SOUND_THEME.tab];
const MODAL_OPEN = soundAssetUrls[UI_SOUND_THEME['modal-open']];
const MENU_OPEN = soundAssetUrls[UI_SOUND_THEME['menu-open']];
const EXPAND = soundAssetUrls[UI_SOUND_THEME.expand];
const CANCEL = soundAssetUrls[UI_SOUND_THEME.cancel];
const PRESS = soundAssetUrls[UI_SOUND_THEME.press];
const SUCCESS = soundAssetUrls[UI_SOUND_THEME.success];
const WARNING = soundAssetUrls[UI_SOUND_THEME.warning];

function NavigationControls(): JSX.Element {
  return (
    <>
      <Controls />
      <TextLink href="/profile" onPress={() => undefined}>
        Profile
      </TextLink>
      <BottomTabBar
        aria-label="Main"
        items={[
          { id: 'home', label: 'Home', icon: HouseIcon, current: true },
          { id: 'find', label: 'Find', icon: SearchIcon, current: false },
        ]}
      />
    </>
  );
}

function LimitedSpaceAction(): JSX.Element {
  const [visible, setVisible] = createSignal(false);
  const start = useMutationButton({
    operation: async (): Promise<'declined'> => {
      await Promise.resolve();
      setVisible(true);
      return 'declined';
    },
    labels: { idle: 'New space', success: 'Ready' },
  });
  return (
    <>
      <Button {...start.buttonProps} />
      <DenialModalView
        denial={{
          title: 'Hosting limit reached',
          icon: HouseIcon,
          dataSet: {},
        }}
        visible={visible()}
        onDismiss={() => setVisible(false)}
      />
    </>
  );
}

// regression: navigation-sounds-too-loud
test('links and top-level tabs play more softly than a primary action', async () => {
  const { audio } = mountTheme(NavigationControls);
  fireEvent.click(screen.getByRole('button', { name: 'press' }));
  await settle();
  fireEvent.click(screen.getByRole('link', { name: 'Profile' }));
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Find' }));
  await settle();
  const primaryVolume = playerOf(audio, PRIMARY)?.volume ?? 0;
  expect(audio.playedSources()).toEqual([PRIMARY, FORWARD, TAB]);
  expect(playerOf(audio, FORWARD)?.volume).toBeLessThan(primaryVolume / 2);
  expect(playerOf(audio, TAB)?.volume).toBeLessThan(primaryVolume / 2);
});

test('non-mutating chrome transitions and routine presses play softly compared to state-mutation outcomes', async () => {
  function ChromeControls(): JSX.Element {
    const cue = useUiCue();
    return (
      <>
        <button type="button" onClick={() => cue('modal-open')}>
          modal
        </button>
        <button type="button" onClick={() => cue('menu-open')}>
          menu
        </button>
        <button type="button" onClick={() => cue('expand')}>
          expand
        </button>
        <button type="button" onClick={() => cue('cancel')}>
          cancel
        </button>
        <button type="button" onClick={() => cue('press')}>
          routine
        </button>
        <button type="button" onClick={() => cue('press-primary')}>
          primary
        </button>
        <button type="button" onClick={() => cue('success')}>
          saved
        </button>
      </>
    );
  }
  const { audio } = mountTheme(ChromeControls);
  for (const name of [
    'modal',
    'menu',
    'expand',
    'cancel',
    'routine',
    'primary',
    'saved',
  ]) {
    fireEvent.click(screen.getByRole('button', { name }));
    await settle();
  }
  const primaryVolume = playerOf(audio, PRIMARY)?.volume ?? 0;
  const successVolume = playerOf(audio, SUCCESS)?.volume ?? 0;
  for (const source of [MODAL_OPEN, MENU_OPEN, EXPAND, CANCEL]) {
    expect(playerOf(audio, source)?.volume).toBeLessThan(primaryVolume / 2);
    expect(playerOf(audio, source)?.volume).toBeLessThan(successVolume / 2);
  }
  expect(playerOf(audio, PRESS)?.volume).toBeLessThan(primaryVolume);
  expect(primaryVolume).toBeLessThan(successVolume);
});

// regression: hosting-limit-sounds-like-success
test('a refused New space action plays only the hosting limit alert', async () => {
  const { audio } = mountTheme(LimitedSpaceAction);
  fireEvent.click(screen.getByRole('button', { name: 'New space' }));
  await settle();
  expect(
    screen.getByRole('dialog', { name: 'Hosting limit reached' })
  ).toBeTruthy();
  expect(audio.playedSources()).toEqual([WARNING]);

  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  flush();
  expect(screen.getByRole('button', { name: 'New space' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ready' })).toBeNull();
});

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
