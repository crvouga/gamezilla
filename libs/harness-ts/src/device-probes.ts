import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import type { TestDevicePorts } from '@libs/app-root-client-ts/test-device-ports';
import { TEST_DEVICE_PORTS_GLOBAL } from '@libs/app-root-client-ts/test-device-ports';
import type {
  MotionPreferencePort,
  MutableMotionPreferencePort,
} from '@pkgs/device-shared-ts/motion-preference';
import { readPersistedSoundsOn } from '@pkgs/sounds-client-ts/solid';
import type {
  AudioPlaybackPort,
  AudioPlayerStatus,
} from '@pkgs/sounds-shared-ts/ports';
import type { RecordingAudioPlaybackPort } from '@pkgs/sounds-shared-ts/recording-audio-playback-port';
import type { HarnessDevice } from './harness';

const RECORDING_AUDIO_METHODS = [
  'players',
  'playedSources',
  'getSource',
  'failNextMatching',
  'failures',
] as const;

function hasMethods(value: object, names: readonly string[]): boolean {
  return names.every((name) => typeof Reflect.get(value, name) === 'function');
}

function isRecordingAudioPlaybackPort(
  port: AudioPlaybackPort
): port is AudioPlaybackPort & RecordingAudioPlaybackPort {
  return hasMethods(port, RECORDING_AUDIO_METHODS);
}

function recordingAudioOf(port: AudioPlaybackPort): RecordingAudioPlaybackPort {
  if (!isRecordingAudioPlaybackPort(port))
    throw new Error('The device audio does not record playback');
  return port;
}

function isMutableMotionPort(
  port: MotionPreferencePort
): port is MutableMotionPreferencePort {
  return hasMethods(port, ['setReduced']);
}

function mutableMotionOf(
  port: MotionPreferencePort
): MutableMotionPreferencePort {
  if (!isMutableMotionPort(port))
    throw new Error('The device motion preference cannot be set');
  return port;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isPlayerStatus(value: unknown): value is AudioPlayerStatus {
  return (
    isRecord(value) &&
    typeof value['playing'] === 'boolean' &&
    typeof value['isLoaded'] === 'boolean' &&
    typeof value['duration'] === 'number' &&
    typeof value['currentTime'] === 'number' &&
    typeof value['didJustFinish'] === 'boolean'
  );
}

function isAudioStateList(
  value: unknown
): value is readonly { source: unknown; status: AudioPlayerStatus }[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry: unknown) =>
        isRecord(entry) && 'source' in entry && isPlayerStatus(entry['status'])
    )
  );
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function isAbsent(value: unknown): value is undefined {
  return value === undefined;
}

const DEVICE_RESULT_CHECKS: {
  readonly [M in keyof TestDevicePorts]: (
    value: unknown
  ) => value is Awaited<ReturnType<TestDevicePorts[M]>>;
} = {
  clipboardWrites: isStringArray,
  hapticCalls: isStringArray,
  soundsOn: isBoolean,
  playedAudioSources: isUnknownArray,
  audioState: isAudioStateList,
  audioFailures: isNumber,
  failAudio: isAbsent,
  setReducedMotion: isAbsent,
};

export function inProcessDevice(
  env: Pick<ClientEnv, 'audio' | 'motion' | 'kv' | 'clipboard' | 'haptics'>
): HarnessDevice {
  const audio = () => recordingAudioOf(env.audio);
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
    hapticCalls: () => {
      if (
        !('calls' in env.haptics) ||
        !Array.isArray(env.haptics.calls) ||
        !env.haptics.calls.every((value: unknown) => typeof value === 'string')
      )
        throw new Error('The device haptics do not retain completed calls');
      return Promise.resolve([...env.haptics.calls]);
    },
    soundsOn: () => readPersistedSoundsOn(env.kv),
    playedAudioSources: () => Promise.resolve(audio().playedSources()),
    audioState: () => {
      const recording = audio();
      return Promise.resolve(
        recording.players().map((player) => ({
          source: recording.getSource(player),
          status: recording.getStatus(player),
        }))
      );
    },
    audioFailures: () => Promise.resolve(audio().failures()),
    failAudio: () => {
      audio().failNextMatching((source) => source === undefined);
      return Promise.resolve();
    },
    setReducedMotion: (reduced) => {
      mutableMotionOf(env.motion).setReduced(reduced);
      return Promise.resolve();
    },
  };
}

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
    const parsed: unknown =
      typeof raw === 'string' ? JSON.parse(raw) : undefined;
    const check = DEVICE_RESULT_CHECKS[method];
    if (!check(parsed))
      throw new Error(`The device answered ${method} with an unexpected value`);
    return parsed;
  }
  return {
    clipboardWrites: () => call('clipboardWrites'),
    hapticCalls: () => call('hapticCalls'),
    soundsOn: () => call('soundsOn'),
    playedAudioSources: () => call('playedAudioSources'),
    audioState: () => call('audioState'),
    audioFailures: () => call('audioFailures'),
    failAudio: () => call('failAudio'),
    setReducedMotion: (reduced) => call('setReducedMotion', reduced),
  };
}
