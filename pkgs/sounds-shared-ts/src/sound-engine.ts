// @io-wall-ok platform

import { recordAudioFailure } from './audio-failure';
import type { AudioPlaybackPort } from './ports';
import { playAudioOrIgnoreAutoplayBlock } from './safe-audio-play';
import type { SoundId } from './sound-id';
import { soundAssetUrls } from './sound-urls';
import { getManifestVolume } from './sound-volumes';

export type SoundEngineOptions = {
  readonly muted?: (() => boolean) | undefined;
  readonly musicMuted?: (() => boolean) | undefined;
  readonly masterVolume?: (() => number) | undefined;
  readonly respectReducedMotion?: boolean | undefined;
  readonly reducedMotion?: (() => boolean) | undefined;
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
  readonly startMusic: (id: SoundId, options?: PlaySoundOptions) => () => void;
  readonly syncMusic: () => void;
  readonly warm: (ids?: readonly SoundId[]) => void;
  readonly dispose: () => void;
};

function createNoopSoundEngine(): SoundEngine {
  return {
    play: () => undefined,
    startMusic: () => () => undefined,
    syncMusic: () => undefined,
    warm: () => undefined,
    dispose: () => undefined,
  };
}

type MusicTrack = {
  readonly id: SoundId;
  readonly options?: PlaySoundOptions | undefined;
};

type MusicControllerArgs = {
  readonly audio: AudioPlaybackPort;
  readonly isMuted: () => boolean;
  readonly isMusicMuted: () => boolean;
  readonly masterVolume: () => number;
  readonly respectReducedMotion: boolean;
  readonly reducedMotion: () => boolean;
};

type MusicState = {
  readonly players: Map<SoundId, AudioPlayerLike>;
  readonly stack: MusicTrack[];
  activeId: SoundId | null;
  playing: boolean;
};

function desiredMusicVolume(
  args: MusicControllerArgs,
  track: MusicTrack | undefined
): number {
  if (track === undefined || args.isMuted() || args.isMusicMuted()) return 0;
  if (args.respectReducedMotion && args.reducedMotion()) return 0;
  const base = track.options?.volume ?? getManifestVolume(track.id);
  return base * args.masterVolume();
}

function playerForMusic(
  state: MusicState,
  audio: AudioPlaybackPort,
  id: SoundId
): AudioPlayerLike {
  const existing = state.players.get(id);
  if (existing) return existing;
  const created = audio.createPlayer(soundAssetUrls[id], 'music');
  state.players.set(id, created);
  return created;
}

function stopActiveMusic(state: MusicState): void {
  if (state.activeId !== null) {
    const player = state.players.get(state.activeId);
    player?.pause?.();
    if (player !== undefined) void seekToStartForEngine(player);
  }
  state.activeId = null;
  state.playing = false;
}

function syncMusicState(args: MusicControllerArgs, state: MusicState): void {
  const track = state.stack.at(-1);
  const volume = desiredMusicVolume(args, track);
  if (track === undefined || volume <= 0) {
    stopActiveMusic(state);
    return;
  }
  const player = playerForMusic(state, args.audio, track.id);
  player.volume = volume;
  if (state.activeId !== track.id) {
    stopActiveMusic(state);
    state.activeId = track.id;
    state.playing = true;
    playAudioOrIgnoreAutoplayBlock(() => player.play());
    return;
  }
  if (!state.playing) {
    state.playing = true;
    playAudioOrIgnoreAutoplayBlock(() => player.play());
  }
}

function createMusicController(args: MusicControllerArgs) {
  const state: MusicState = {
    players: new Map<SoundId, AudioPlayerLike>(),
    stack: [],
    activeId: null,
    playing: false,
  };
  const sync = (): void => syncMusicState(args, state);
  const start = (id: SoundId, options?: PlaySoundOptions): (() => void) => {
    const entry: MusicTrack = { id, options };
    state.stack.push(entry);
    sync();
    return () => {
      const index = state.stack.lastIndexOf(entry);
      if (index >= 0) state.stack.splice(index, 1);
      sync();
    };
  };
  const dispose = (): void => {
    state.stack.length = 0;
    stopActiveMusic(state);
    for (const player of state.players.values()) player.remove();
    state.players.clear();
  };
  return { start, sync, dispose };
}

export function createSoundEngine(options: SoundEngineOptions): SoundEngine {
  const audio = options.audio;
  if (typeof audio.createPlayer !== 'function') {
    return createNoopSoundEngine();
  }

  const isMuted = options.muted ?? (() => false);
  const isMusicMuted = options.musicMuted ?? (() => false);
  const masterVolume = options.masterVolume ?? (() => 1);
  const respectReducedMotion = options.respectReducedMotion ?? true;
  const reducedMotion = options.reducedMotion ?? isReducedMotionEnabled;
  const players = new Map<SoundId, AudioPlayerLike>();
  const music = createMusicController({
    audio,
    isMuted,
    isMusicMuted,
    masterVolume,
    respectReducedMotion,
    reducedMotion,
  });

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
    music.sync();
  }

  function dispose(): void {
    music.dispose();
    for (const player of players.values()) {
      player.remove();
    }
    players.clear();
  }

  return {
    play,
    startMusic: music.start,
    syncMusic: music.sync,
    warm,
    dispose,
  };
}
