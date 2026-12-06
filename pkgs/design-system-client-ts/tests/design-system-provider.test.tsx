import { describe, expect, test } from 'bun:test';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DesignSystemProvider } from '@pkgs/design-system-client-ts/design-system-provider';
import {
  MusicToggleButton,
  SoundPreferenceRows,
  useSoundMenuAction,
} from '@pkgs/design-system-client-ts/sound-controls';
import { UI_SOUND_THEME } from '@pkgs/design-system-client-ts/ui-sound-theme';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';
import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { recordAudioPlayback } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { HouseIcon, SearchIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';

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

function mountDesignSystem(
  content: () => JSX.Element = Controls,
  options: { readonly reducedMotion?: boolean } = {}
) {
  const audio = recordAudioPlayback(createInMemoryAudioPlaybackPort());
  const haptics = createRecordingHaptics();
  const { clock, timers } = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <DesignSystemProvider
        audio={audio}
        haptics={haptics}
        reducedMotion={options.reducedMotion}
        fixedLayout={{ width: 1024, height: 768 }}
      >
        <SurfaceStackProvider>{content()}</SurfaceStackProvider>
      </DesignSystemProvider>
    </ClockProvider>
  ));
  flush();
  return { audio, haptics, clock };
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

// regression: navigation-sounds-too-loud
test('links and top-level tabs play more softly than a primary action', async () => {
  const { audio } = mountDesignSystem(NavigationControls);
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
  const { audio } = mountDesignSystem(ChromeControls);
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

describe('DesignSystemProvider cues', () => {
  test('a cue plays the theme sound and fires haptic feedback', async () => {
    const { audio, haptics } = mountDesignSystem();
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).toContain(PRIMARY);
    expect(haptics.calls).toEqual(['selection']);
  });

  test('reducedMotion attenuates both sound playback and haptic feedback', async () => {
    const { audio, haptics } = mountDesignSystem(Controls, {
      reducedMotion: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).toEqual([]);
    expect(haptics.calls).toEqual([]);
  });

  test('a muted app plays nothing', async () => {
    const { audio } = mountDesignSystem();
    fireEvent.click(screen.getByRole('button', { name: 'mute' }));
    flush();
    const before = audio.playedSources().length;
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).toHaveLength(before);
    expect(audio.playedSources()).not.toContain(PRIMARY);
  });

  test('a volume of zero plays nothing', async () => {
    const { audio } = mountDesignSystem();
    fireEvent.click(screen.getByRole('button', { name: 'silence' }));
    flush();
    fireEvent.click(screen.getByRole('button', { name: 'press' }));
    await settle();
    expect(audio.playedSources()).not.toContain(PRIMARY);
  });

  test('a chosen volume sets how loud the sound plays', async () => {
    const { audio, clock } = mountDesignSystem();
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
});

describe('DesignSystemProvider controls', () => {
  test('SoundPreferenceRows and useSoundMenuAction stay synchronized', async () => {
    function PairedControls(): JSX.Element {
      const action = useSoundMenuAction();
      return (
        <>
          <MenuSection title="Preferences" description="On this device">
            <SoundPreferenceRows />
          </MenuSection>
          <OverflowMenuButton
            actions={[action()]}
            trigger={<span>Menu</span>}
            aria-label="Sound menu"
          />
        </>
      );
    }
    mountDesignSystem(PairedControls);
    const toggle = screen.getByRole('switch', { name: 'Sound effects' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(await screen.findByRole('slider', { name: 'Volume' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sound menu' }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Mute sound effects' })
    );
    flush();
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('slider', { name: 'Volume' })).toBeNull();
  });

  test('Game music switch and MusicToggleButton stay synchronized and follow Sound effects mute', () => {
    function MusicControls(): JSX.Element {
      return (
        <>
          <MenuSection title="Preferences" description="On this device">
            <SoundPreferenceRows />
          </MenuSection>
          <MusicToggleButton testId="battle" />
        </>
      );
    }
    mountDesignSystem(MusicControls);
    const musicSwitch = screen.getByRole('switch', { name: 'Game music' });
    const boardToggle = screen.getByRole('button', { name: 'Music' });
    expect(musicSwitch.getAttribute('aria-checked')).toBe('true');
    expect(boardToggle.getAttribute('data-testid')).toBe('battle-music-toggle');
    fireEvent.click(boardToggle);
    flush();
    expect(musicSwitch.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('button', { name: 'Music off' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }));
    flush();
    expect(screen.queryByRole('switch', { name: 'Game music' })).toBeNull();
    expect(screen.queryByTestId('battle-music-toggle')).toBeNull();
  });
});
