import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import {
  booleanKvCodec,
  jsonKvCodec,
} from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import { recordAudioFailure } from '@pkgs/sounds-shared-ts/audio-failure';
import type {
  PlayableAudioPlayer,
  PlayFromStartHandle,
} from '@pkgs/sounds-shared-ts/play-from-start';
import { createPlayFromStart } from '@pkgs/sounds-shared-ts/play-from-start';
import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
  AudioPlayerStatus,
} from '@pkgs/sounds-shared-ts/ports';
import type {
  PlaySoundOptions,
  SoundEngine,
} from '@pkgs/sounds-shared-ts/sound-engine';
import { createSoundEngine } from '@pkgs/sounds-shared-ts/sound-engine';
import type { SoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { Sounds } from '@pkgs/sounds-shared-ts/sound-id';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  onCleanup,
  type ParentProps,
} from 'solid-js';

const AudioPlaybackContext = defineContext<AudioPlaybackPort>('AudioPlayback');

export type AudioPlaybackProviderProps = ParentProps<{
  readonly value: AudioPlaybackPort;
}>;

export const AudioPlaybackProvider: (
  props: AudioPlaybackProviderProps
) => JSX.Element = AudioPlaybackContext.Provider;

export function useAudioPlaybackPort(): AudioPlaybackPort {
  return AudioPlaybackContext.use();
}

export function createAudioPlayer(source?: unknown): AudioPlayerHandle {
  const port = useAudioPlaybackPort();
  const player = port.createPlayer(source);
  onCleanup(() => {
    try {
      player.remove();
    } catch (error) {
      recordAudioFailure('remove audio player', error);
    }
  });
  return player;
}

export function createAudioPlayerStatus(
  player: AudioPlayerHandle
): Accessor<AudioPlayerStatus> {
  const port = useAudioPlaybackPort();
  return createSubscriptionSignal({
    getSnapshot: () => port.getStatus(player),
    subscribe: (listener) => port.subscribeStatus(player, () => listener()),
  });
}

async function warmPlayer(player: PlayableAudioPlayer): Promise<void> {
  try {
    await player.seekTo(0);
    player.pause?.();
  } catch (error) {
    recordAudioFailure('warm audio player', error);
  }
}

export function warmAudioPlayers(
  players: readonly PlayableAudioPlayer[],
  handles: readonly PlayFromStartHandle[]
): void {
  const state = { cancelled: false };
  void (async () => {
    for (const player of players) {
      if (state.cancelled) return;
      await warmPlayer(player);
    }
  })();
  onCleanup(() => {
    state.cancelled = true;
    for (const handle of handles) handle.cancel();
  });
}

function ownKeysOf<K extends string>(
  record: Readonly<Record<K, unknown>>
): K[] {
  return Object.keys(record).filter((key): key is K => key in record);
}

function isComplete<K extends string, V>(
  partial: Partial<Record<K, V>>,
  keys: readonly K[]
): partial is Readonly<Record<K, V>> {
  return keys.every((key) => partial[key] !== undefined);
}

function recordFromKeys<K extends string, V>(
  keys: readonly K[],
  read: (key: K) => V
): Readonly<Record<K, V>> {
  const out: Partial<Record<K, V>> = {};
  for (const key of keys) out[key] = read(key);
  if (!isComplete(out, keys)) {
    throw new Error('recordFromKeys: a key was read without a value');
  }
  return out;
}

export function createPlayFromStartHandles<K extends string>(
  players: Readonly<Record<K, PlayableAudioPlayer>>
): Readonly<Record<K, PlayFromStartHandle>> {
  return recordFromKeys(ownKeysOf(players), (key) =>
    createPlayFromStart(() => players[key])
  );
}

const SOUNDS_MUTED_ROW_KEY = asKeyword('ui.prefs/sounds-muted');
const SOUNDS_VALUE_ATTR = asKeyword('ui.prefs/value');
const SOUNDS_MUTED_CODEC = booleanKvCodec(SOUNDS_VALUE_ATTR);

export async function readPersistedSoundsOn(
  kv: Pick<Kv, 'get'>
): Promise<boolean> {
  const record = await kv.get(SOUNDS_MUTED_ROW_KEY);
  return !(record === null
    ? false
    : (SOUNDS_MUTED_CODEC.decode(record) ?? false));
}

const SOUNDS_VOLUME_ROW_KEY = asKeyword('ui.prefs/sounds-master-volume');
const SOUNDS_VOLUME_CODEC = jsonKvCodec<number>(
  SOUNDS_VALUE_ATTR,
  (value): value is number =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
);

export type SoundsPreference = {
  readonly muted: Accessor<boolean>;
  readonly masterVolume: Accessor<number>;
  readonly setMuted: (next: boolean | ((prev: boolean) => boolean)) => void;
  readonly setMasterVolume: (next: number | ((prev: number) => number)) => void;
};

const SoundsPreferenceContext =
  defineContext<SoundsPreference>('SoundsPreference');

export function SoundsPreferenceProvider(props: ParentProps): JSX.Element {
  const [muted, setMuted] = createKvState<boolean>({
    key: SOUNDS_MUTED_ROW_KEY,
    default: false,
    codec: SOUNDS_MUTED_CODEC,
  });
  const [masterVolume, setMasterVolume] = createKvState<number>({
    key: SOUNDS_VOLUME_ROW_KEY,
    default: 1,
    codec: SOUNDS_VOLUME_CODEC,
  });
  const value: SoundsPreference = {
    muted,
    masterVolume,
    setMuted,
    setMasterVolume,
  };
  return (
    <SoundsPreferenceContext.Provider value={value}>
      {props.children}
    </SoundsPreferenceContext.Provider>
  );
}

export function useSoundsPreference(): SoundsPreference {
  return SoundsPreferenceContext.use();
}

const SoundEngineContext = defineContext<Accessor<SoundEngine>>('SoundEngine');

/**
 * Builds a {@link SoundEngine} from the preference + audio port. The engine is
 * rebuilt (and the previous one disposed) whenever mute / volume change.
 */
export function SoundEngineProvider(props: ParentProps): JSX.Element {
  const prefs = useSoundsPreference();
  const audio = useAudioPlaybackPort();
  const engine = createMemo<SoundEngine>(() => {
    const built = createSoundEngine({
      muted: prefs.muted(),
      masterVolume: prefs.masterVolume(),
      audio,
    });
    onCleanup(() => built.dispose());
    return built;
  });
  return (
    <SoundEngineContext.Provider value={engine}>
      {props.children}
    </SoundEngineContext.Provider>
  );
}

export type SoundEngineApi = {
  readonly play: (id: SoundId, options?: PlaySoundOptions) => void;
  readonly Sounds: typeof Sounds;
};

export function useSoundEngine(): SoundEngineApi {
  const engine = SoundEngineContext.use();
  return {
    play: (id, options) => engine().play(id, options),
    Sounds,
  };
}

export function useOptionalSoundEngine(): Accessor<SoundEngine> | undefined {
  return SoundEngineContext.useOptional();
}

export function useSound(id: SoundId): {
  readonly play: (options?: PlaySoundOptions) => void;
} {
  const { play } = useSoundEngine();
  return { play: (options) => play(id, options) };
}
