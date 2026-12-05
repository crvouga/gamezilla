// @io-wall-ok platform

import { recordAudioFailure } from './audio-failure';
import type { AudioPlaybackPort } from './ports';
import { playAudioOrIgnoreAutoplayBlock } from './safe-audio-play';
import type { SoundId } from './sound-id';
import { soundAssetUrls } from './sound-urls';
import { getManifestVolume } from './sound-volumes';

export type SoundEngineOptions = {
  readonly muted?: () => boolean;
  readonly masterVolume?: () => number;
  readonly respectReducedMotion?: boolean;
  readonly reducedMotion?: () => boolean;
  readonly audio: AudioPlaybackPort;
};

export type PlaySoundOptions = {
  readonly volume?: number;
};

const WARM_SOUND_IDS: readonly SoundId[] = [
  'navigation.click',
  'feedback.success',
  'feedback.error',
];

type AudioPlayerLike = {
  volume: number;
  seekTo: (seconds: number) => Promise<void>;
  play: () => void;
  pause?: () => void;
  remove: () => void;
};

async function warmPlayer(player: AudioPlayerLike): Promise<void> {
  try {
    await player.seekTo(0);
    player.pause?.();
  } catch (error) {
    recordAudioFailure('warm', error);
  }
}

async function seekToStartForEngine(player: AudioPlayerLike): Promise<void> {
  try {
    await player.seekTo(0);
  } catch (error) {
    recordAudioFailure('seek to start', error);
  }
}

async function playFromStart(player: AudioPlayerLike): Promise<void> {
  try {
    await seekToStartForEngine(player);
    playAudioOrIgnoreAutoplayBlock(() => player.play());
  } catch (error) {
    recordAudioFailure('play from start', error);
  }
}

function isReducedMotionEnabled(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export type SoundEngine = {
  readonly play: (id: SoundId, options?: PlaySoundOptions) => void;
  readonly warm: (ids?: readonly SoundId[]) => void;
  readonly dispose: () => void;
};

function createNoopSoundEngine(): SoundEngine {
  return {
    play: () => undefined,
    warm: () => undefined,
    dispose: () => undefined,
  };
}

export function createSoundEngine(options: SoundEngineOptions): SoundEngine {
  const audio = options.audio;
  if (typeof audio.createPlayer !== 'function') {
    return createNoopSoundEngine();
  }

  const isMuted = options.muted ?? (() => false);
  const masterVolume = options.masterVolume ?? (() => 1);
  const respectReducedMotion = options.respectReducedMotion ?? true;
  const reducedMotion = options.reducedMotion ?? isReducedMotionEnabled;
  const players = new Map<SoundId, AudioPlayerLike>();

  function getPlayer(id: SoundId): AudioPlayerLike {
    const existing = players.get(id);
    if (existing) return existing;
    const source = soundAssetUrls[id];
    const player = audio.createPlayer(source);
    players.set(id, player);
    return player;
  }

  function warm(ids: readonly SoundId[] = WARM_SOUND_IDS): void {
    void (async () => {
      for (const id of ids) {
        await warmPlayer(getPlayer(id));
      }
    })();
  }

  function play(id: SoundId, playOptions?: PlaySoundOptions): void {
    if (isMuted()) return;
    if (respectReducedMotion && reducedMotion()) return;

    const manifestVolume = getManifestVolume(id);
    const volume = (playOptions?.volume ?? manifestVolume) * masterVolume();
    if (volume <= 0) return;

    const player = getPlayer(id);
    player.volume = volume;
    void playFromStart(player);
  }

  function dispose(): void {
    for (const player of players.values()) {
      player.remove();
    }
    players.clear();
  }

  return { play, warm, dispose };
}
