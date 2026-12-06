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
  createEffect,
  createMemo,
  onCleanup,
  type ParentProps,
  untrack,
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

export function useOptionalAudioPlaybackPort(): AudioPlaybackPort | undefined {
  return AudioPlaybackContext.useOptional();
}

export function createAudioPlayer(source?: unknown): AudioPlayerHandle {
  const port = useAudioPlaybackPort();
  const player = port.createPlayer(source);
  onCleanup(() => {
    try {
      player.remove();
    } catch (error) {
      recordAudioFailure('remove player', error);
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
    recordAudioFailure('warm player', error);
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

function ownPlayerKeys<K extends string>(
  players: Readonly<Record<K, PlayableAudioPlayer>>
): readonly K[] {
  return Object.keys(players).filter((key): key is K => key in players);
}

function hasHandleForEveryKey<K extends string>(
  handles: Readonly<Record<string, PlayFromStartHandle>>,
  keys: readonly K[]
): handles is Readonly<Record<K, PlayFromStartHandle>> {
  return keys.every((key) => key in handles);
}

export function createPlayFromStartHandles<K extends string>(
  players: Readonly<Record<K, PlayableAudioPlayer>>
): Readonly<Record<K, PlayFromStartHandle>> {
  const keys = ownPlayerKeys(players);
  const handles: Readonly<Record<string, PlayFromStartHandle>> =
    Object.fromEntries(
      keys.map((key) => [key, createPlayFromStart(() => players[key])] as const)
    );
  if (!hasHandleForEveryKey(handles, keys)) {
    throw new Error(
      'createPlayFromStartHandles: missing a handle for a player'
    );
  }
  return handles;
}

const SOUNDS_MUTED_ROW_KEY = asKeyword('ui.prefs/sounds-muted');
const MUSIC_MUTED_ROW_KEY = asKeyword('ui.prefs/music-muted');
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
  readonly musicMuted: Accessor<boolean>;
  readonly masterVolume: Accessor<number>;
  readonly setMuted: (next: boolean | ((prev: boolean) => boolean)) => void;
  readonly setMusicMuted: (
    next: boolean | ((prev: boolean) => boolean)
  ) => void;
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
  const [musicMuted, setMusicMuted] = createKvState<boolean>({
    key: MUSIC_MUTED_ROW_KEY,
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
    musicMuted,
    masterVolume,
    setMuted,
    setMusicMuted,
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

export function useOptionalSoundsPreference(): SoundsPreference | undefined {
  return SoundsPreferenceContext.useOptional();
}

const SoundEngineContext = defineContext<Accessor<SoundEngine>>('SoundEngine');

export function SoundEngineProvider(
  props: ParentProps<{ readonly reducedMotion?: Accessor<boolean> | undefined }>
): JSX.Element {
  const prefs = useSoundsPreference();
  const audio = useAudioPlaybackPort();
  const engine = createMemo<SoundEngine>(() => {
    const built = createSoundEngine({
      muted: prefs.muted,
      musicMuted: prefs.musicMuted,
      masterVolume: prefs.masterVolume,
      reducedMotion: props.reducedMotion,
      audio,
    });
    onCleanup(() => built.dispose());
    return built;
  });
  createEffect(
    () => ({
      current: engine(),
      muted: prefs.muted(),
      musicMuted: prefs.musicMuted(),
      volume: prefs.masterVolume(),
      reducedMotion: props.reducedMotion?.() === true,
    }),
    ({ current }) => untrack(() => current.syncMusic())
  );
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
