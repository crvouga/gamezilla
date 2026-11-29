import {
  controllableWebMotionPreference,
  wallWebMotionPreference,
} from '@pkgs/device-client-ts/wall-web-motion-preference';
import {
  type ClipboardPort,
  recordClipboard,
} from '@pkgs/device-shared-ts/clipboard';
import type { MutableMotionPreferencePort } from '@pkgs/device-shared-ts/motion-preference';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { readPersistedSoundsOn } from '@pkgs/sounds-client-ts/solid';
import type {
  AudioPlaybackPort,
  AudioPlayerStatus,
} from '@pkgs/sounds-shared-ts/ports';
import { recordAudioPlayback } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';

export const TEST_DEVICE_PORTS_GLOBAL = '__testDevicePorts';

export type TestDevicePorts = {
  readonly clipboardWrites: () => readonly string[];
  readonly soundsOn: () => Promise<boolean>;
  readonly playedAudioSources: () => readonly unknown[];
  readonly audioState: () => readonly {
    source: unknown;
    status: AudioPlayerStatus;
  }[];
  readonly audioFailures: () => number;
  readonly failAudio: () => void;
  readonly setReducedMotion: (reduced: boolean) => void;
};

/** Test builds expose injected device boundaries, as they expose local SQL. */
export function webDevicePorts(
  audio: AudioPlaybackPort,
  kv: Kv,
  clipboard: ClipboardPort
) {
  const env = import.meta.env as { VITE_TEST_HOOKS?: string };
  if (env.VITE_TEST_HOOKS !== '1')
    return { audio, motion: wallWebMotionPreference(), clipboard };
  const recording = recordAudioPlayback(audio);
  const copied = recordClipboard(clipboard);
  const motion: MutableMotionPreferencePort = controllableWebMotionPreference();
  const hook: TestDevicePorts = {
    clipboardWrites: () => [...copied.writes],
    soundsOn: () => readPersistedSoundsOn(kv),
    playedAudioSources: recording.playedSources,
    audioState: () =>
      recording.players().map((player) => ({
        source: recording.getSource(player),
        status: recording.getStatus(player),
      })),
    audioFailures: recording.failures,
    failAudio: () =>
      recording.failNextMatching((source) => source === undefined),
    setReducedMotion: motion.setReduced,
  };
  Reflect.set(globalThis, TEST_DEVICE_PORTS_GLOBAL, hook);
  return { audio: recording, motion, clipboard: copied };
}
