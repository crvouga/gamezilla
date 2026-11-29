import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { TestDevicePorts } from '@libs/app-root-client-ts/test-device-ports';
import { TEST_DEVICE_PORTS_GLOBAL } from '@libs/app-root-client-ts/test-device-ports';
import type { MutableMotionPreferencePort } from '@pkgs/device-shared-ts/motion-preference';
import { readPersistedSoundsOn } from '@pkgs/sounds-client-ts/solid';
import type { RecordingAudioPlaybackPort } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';
import type { HarnessDevice } from './harness';

/** Direct probes of injected devices, never the app's playback indicator. */
export function inProcessDevice(
  env: Pick<ClientEnv, 'audio' | 'motion' | 'kv' | 'clipboard'>
): HarnessDevice {
  const audio = env.audio as RecordingAudioPlaybackPort;
  const motion = env.motion as MutableMotionPreferencePort;
  return {
    clipboardWrites: () => {
      if (
        !('writes' in env.clipboard) ||
        !Array.isArray(env.clipboard.writes) ||
        !env.clipboard.writes.every(
          (value: unknown) => typeof value === 'string'
        )
      )
        throw new Error(
          'The device clipboard does not retain completed writes'
        );
      return Promise.resolve([...env.clipboard.writes]);
    },
    soundsOn: () => readPersistedSoundsOn(env.kv),
    playedAudioSources: () => Promise.resolve(audio.playedSources()),
    audioState: () =>
      Promise.resolve(
        audio.players().map((player) => ({
          source: audio.getSource(player),
          status: audio.getStatus(player),
        }))
      ),
    audioFailures: () => Promise.resolve(audio.failures()),
    failAudio: () => {
      audio.failNextMatching((source) => source === undefined);
      return Promise.resolve();
    },
    setReducedMotion: (reduced) => {
      motion.setReduced(reduced);
      return Promise.resolve();
    },
  };
}

/** The live page exposes its actual injected device ports in test builds. */
export function webviewDevice(view: {
  evaluate(script: string): Promise<unknown>;
}): HarnessDevice {
  async function call<M extends keyof TestDevicePorts>(
    method: M,
    arg?: boolean
  ): Promise<Awaited<ReturnType<TestDevicePorts[M]>>> {
    const hook = `globalThis[${JSON.stringify(TEST_DEVICE_PORTS_GLOBAL)}]`;
    const script = `(async () => JSON.stringify(await ${hook}.${method}(${arg === undefined ? '' : String(arg)})))()`;
    const raw = await view.evaluate(script);
    return (typeof raw === 'string' ? JSON.parse(raw) : undefined) as Awaited<
      ReturnType<TestDevicePorts[M]>
    >;
  }
  return {
    clipboardWrites: () => call('clipboardWrites'),
    soundsOn: () => call('soundsOn'),
    playedAudioSources: () => call('playedAudioSources'),
    audioState: () => call('audioState'),
    audioFailures: () => call('audioFailures'),
    failAudio: () => call('failAudio'),
    setReducedMotion: (reduced) => call('setReducedMotion', reduced),
  };
}
