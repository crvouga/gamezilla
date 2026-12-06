import { useClock } from '@pkgs/clock-client-ts/solid';
import { useOptionalHaptics } from '@pkgs/device-client-ts/solid';
import type { HapticsPort } from '@pkgs/device-shared-ts/haptics';
import {
  AudioPlaybackProvider,
  SoundEngineProvider,
  SoundsPreferenceProvider,
  useOptionalAudioPlaybackPort,
  useOptionalSoundEngine,
  useOptionalSoundsPreference,
} from '@pkgs/sounds-client-ts/solid';
import type { AudioPlaybackPort } from '@pkgs/sounds-shared-ts/ports';
import {
  ThemeProvider,
  type ThemeProviderProps,
  UiCueProvider,
  useOptionalColorScheme,
  useOptionalReducedMotion,
} from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createPolicedCuePort } from '../ui-sound-theme';

export type DesignSystemProviderProps = ThemeProviderProps & {
  /** Audio port for UI sound cues; when omitted, inherits ancestor audio or stays silent. */
  readonly audio?: AudioPlaybackPort | undefined;
  /** Haptics port for UI tactile feedback; defaults to ancestor haptics or no-op. */
  readonly haptics?: HapticsPort | undefined;
};

function CueBridge(props: {
  readonly haptics: HapticsPort;
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useOptionalSoundEngine();
  const clock = useClock();
  const reducedMotion = useOptionalReducedMotion();
  const guardedHaptics: HapticsPort = {
    selection: () => {
      if (reducedMotion?.() !== true) props.haptics.selection();
    },
    success: () => {
      if (reducedMotion?.() !== true) props.haptics.success();
    },
    error: () => {
      if (reducedMotion?.() !== true) props.haptics.error();
    },
  };
  const port = createPolicedCuePort(
    (sound, options) => engine?.().play(sound, options),
    clock,
    guardedHaptics
  );
  return <UiCueProvider value={port}>{props.children}</UiCueProvider>;
}

function EngineLayer(props: {
  readonly audioAvailable: boolean;
  readonly haptics: HapticsPort;
  readonly children: JSX.Element;
}): JSX.Element {
  const reducedMotion = useOptionalReducedMotion();
  if (!props.audioAvailable) {
    return (
      <CueBridge haptics={props.haptics}>{props.children}</CueBridge>
    );
  }
  return (
    <SoundEngineProvider reducedMotion={reducedMotion}>
      <CueBridge haptics={props.haptics}>{props.children}</CueBridge>
    </SoundEngineProvider>
  );
}

function PreferenceLayer(props: {
  readonly audioAvailable: boolean;
  readonly haptics: HapticsPort;
  readonly children: JSX.Element;
}): JSX.Element {
  const existing = useOptionalSoundsPreference();
  if (existing !== undefined) {
    return (
      <EngineLayer
        audioAvailable={props.audioAvailable}
        haptics={props.haptics}
      >
        {props.children}
      </EngineLayer>
    );
  }
  return (
    <SoundsPreferenceProvider>
      <EngineLayer
        audioAvailable={props.audioAvailable}
        haptics={props.haptics}
      >
        {props.children}
      </EngineLayer>
    </SoundsPreferenceProvider>
  );
}

function AudioLayer(props: {
  readonly explicitAudio: AudioPlaybackPort | undefined;
  readonly inheritedAudio: AudioPlaybackPort | undefined;
  readonly haptics: HapticsPort;
  readonly children: JSX.Element;
}): JSX.Element {
  if (props.explicitAudio !== undefined) {
    return (
      <AudioPlaybackProvider value={props.explicitAudio}>
        <PreferenceLayer audioAvailable haptics={props.haptics}>
          {props.children}
        </PreferenceLayer>
      </AudioPlaybackProvider>
    );
  }
  return (
    <PreferenceLayer
      audioAvailable={props.inheritedAudio !== undefined}
      haptics={props.haptics}
    >
      {props.children}
    </PreferenceLayer>
  );
}

/**
 * Unified root provider composing theme tokens, responsive layout, reduced motion,
 * persisted sound preferences, audio cue engine, and optional tactile feedback.
 */
export function DesignSystemProvider(
  props: DesignSystemProviderProps
): JSX.Element {
  const inheritedAudio = useOptionalAudioPlaybackPort();
  const inheritedHaptics = useOptionalHaptics();
  const haptics = props.haptics ?? inheritedHaptics;
  const existingColorScheme = useOptionalColorScheme();
  const reuseOuterTheme =
    existingColorScheme !== undefined &&
    props.colorScheme === undefined &&
    props.reducedMotion === undefined &&
    props.fixedLayout === undefined &&
    props.manageDocumentTheme === false;
  if (reuseOuterTheme) {
    return (
      <AudioLayer
        explicitAudio={props.audio}
        inheritedAudio={inheritedAudio}
        haptics={haptics}
      >
        {props.children}
      </AudioLayer>
    );
  }
  return (
    <ThemeProvider
      reducedMotion={props.reducedMotion}
      colorScheme={props.colorScheme}
      manageDocumentTheme={props.manageDocumentTheme}
      transparent={props.transparent}
      fixedLayout={props.fixedLayout}
    >
      <AudioLayer
        explicitAudio={props.audio}
        inheritedAudio={inheritedAudio}
        haptics={haptics}
      >
        {props.children}
      </AudioLayer>
    </ThemeProvider>
  );
}
