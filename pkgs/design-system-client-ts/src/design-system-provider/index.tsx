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
import { createMemo, Show } from 'solid-js';
import { createPolicedCuePort } from '../ui-sound-theme';

export type DesignSystemProviderProps = ThemeProviderProps & {
  /** Audio port for UI sound cues; when omitted, inherits ancestor audio or stays silent. */
  readonly audio?: AudioPlaybackPort | undefined;
  /** Haptics port for UI tactile feedback; defaults to ancestor haptics or no-op. */
  readonly haptics?: HapticsPort | undefined;
};

function CueBridge(props: {
  readonly haptics?: HapticsPort | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useOptionalSoundEngine();
  const clock = useClock();
  const inheritedHaptics = useOptionalHaptics();
  const reducedMotion = useOptionalReducedMotion();
  const guardedHaptics: HapticsPort = {
    selection: () => {
      if (reducedMotion?.() !== true) {
        (props.haptics ?? inheritedHaptics).selection();
      }
    },
    success: () => {
      if (reducedMotion?.() !== true) {
        (props.haptics ?? inheritedHaptics).success();
      }
    },
    error: () => {
      if (reducedMotion?.() !== true) {
        (props.haptics ?? inheritedHaptics).error();
      }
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
  readonly haptics?: HapticsPort | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const reducedMotion = useOptionalReducedMotion();
  return (
    <Show
      when={props.audioAvailable}
      fallback={<CueBridge haptics={props.haptics}>{props.children}</CueBridge>}
    >
      <SoundEngineProvider reducedMotion={reducedMotion}>
        <CueBridge haptics={props.haptics}>{props.children}</CueBridge>
      </SoundEngineProvider>
    </Show>
  );
}

function PreferenceLayer(props: {
  readonly audioAvailable: boolean;
  readonly haptics?: HapticsPort | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const existing = useOptionalSoundsPreference();
  return (
    <Show
      when={existing === undefined}
      fallback={
        <EngineLayer
          audioAvailable={props.audioAvailable}
          haptics={props.haptics}
        >
          {props.children}
        </EngineLayer>
      }
    >
      <SoundsPreferenceProvider>
        <EngineLayer
          audioAvailable={props.audioAvailable}
          haptics={props.haptics}
        >
          {props.children}
        </EngineLayer>
      </SoundsPreferenceProvider>
    </Show>
  );
}

function AudioLayer(props: {
  readonly explicitAudio: AudioPlaybackPort | undefined;
  readonly inheritedAudio: AudioPlaybackPort | undefined;
  readonly haptics?: HapticsPort | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <Show
      when={props.explicitAudio}
      keyed
      fallback={
        <PreferenceLayer
          audioAvailable={props.inheritedAudio !== undefined}
          haptics={props.haptics}
        >
          {props.children}
        </PreferenceLayer>
      }
    >
      {(audio) => (
        <AudioPlaybackProvider value={audio}>
          <PreferenceLayer audioAvailable haptics={props.haptics}>
            {props.children}
          </PreferenceLayer>
        </AudioPlaybackProvider>
      )}
    </Show>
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
  const existingColorScheme = useOptionalColorScheme();
  const reuseOuterTheme = createMemo(
    () =>
      existingColorScheme !== undefined &&
      props.colorScheme === undefined &&
      props.reducedMotion === undefined &&
      props.fixedLayout === undefined &&
      props.manageDocumentTheme === false
  );
  return (
    <Show
      when={reuseOuterTheme()}
      fallback={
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
            haptics={props.haptics}
          >
            {props.children}
          </AudioLayer>
        </ThemeProvider>
      }
    >
      <AudioLayer
        explicitAudio={props.audio}
        inheritedAudio={inheritedAudio}
        haptics={props.haptics}
      >
        {props.children}
      </AudioLayer>
    </Show>
  );
}
