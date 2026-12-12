// @io-wall-ok platform

import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
  AudioPlayerStatus,
} from './ports';
import type {
  AudioContextLike,
  BufferAudioEngine,
  PlayerBackend,
  PlayerBackendEvents,
} from './web-audio-buffer-backend';
import { createBufferBackend } from './web-audio-buffer-backend';

type StatusListener = (status: AudioPlayerStatus) => void;

type WebPlayer = AudioPlayerHandle & {
  readonly __status: () => AudioPlayerStatus;
  readonly __listeners: Set<StatusListener>;
};

export function resolveWebAudioSource(source: unknown): string | null {
  if (typeof source === 'string') return source;
  if (source instanceof URL) return source.href;
  if (
    source !== null &&
    typeof source === 'object' &&
    'uri' in source &&
    typeof source.uri === 'string'
  ) {
    return source.uri;
  }
  return null;
}

function isOwnClip(url: string): boolean {
  return /^(blob:|data:)/i.test(url);
}

const STATUS_EVENTS = [
  'loadedmetadata',
  'canplay',
  'play',
  'playing',
  'pause',
  'timeupdate',
  'seeked',
  'durationchange',
  'emptied',
] as const;

type ElementBackend = PlayerBackend & {
  replace(url: string | null): void;
};

function createEffectChannel() {
  let active: PlayerBackend | undefined;
  return {
    play(next: PlayerBackend): void | Promise<void> {
      const previous = active;
      active = next;
      if (previous !== next) previous?.pause();
      if (active === next) return next.play();
    },
    release(player: PlayerBackend): void {
      if (active === player) active = undefined;
    },
  };
}

function createElementBackend(
  url: string | null,
  volume: number,
  events: PlayerBackendEvents,
  loop: boolean
): ElementBackend {
  const el = new Audio();
  el.preload = 'auto';
  el.volume = volume;
  el.loop = loop;
  if (url !== null) el.src = url;
  for (const event of STATUS_EVENTS) {
    el.addEventListener(event, events.changed);
  }
  el.addEventListener('ended', events.ended);
  return {
    play: () => el.play(),
    pause: () => el.pause(),
    seekTo(seconds) {
      el.currentTime = seconds;
    },
    setVolume(value) {
      el.volume = value;
    },
    status: () => ({
      playing: !el.paused && !el.ended,
      isLoaded: el.readyState >= HTMLMediaElement.HAVE_METADATA,
      duration: Number.isFinite(el.duration) ? el.duration : 0,
      currentTime: el.currentTime,
    }),
    replace(next) {
      if (next === null) el.removeAttribute('src');
      else el.src = next;
      el.load();
    },
    dispose() {
      el.pause();
      el.removeAttribute('src');
      el.load();
    },
  };
}

type WebPlayerState = {
  readonly listeners: Set<StatusListener>;
  readonly loop: boolean;
  didJustFinish: boolean;
  volumeLevel: number;
  element: ElementBackend | null;
};

type EffectChannel = ReturnType<typeof createEffectChannel>;

function createStatusEmitter(
  state: WebPlayerState,
  backend: () => PlayerBackend
): {
  readonly status: () => AudioPlayerStatus;
  readonly emit: () => void;
  readonly events: PlayerBackendEvents;
} {
  const status = (): AudioPlayerStatus => ({
    ...backend().status(),
    didJustFinish: state.didJustFinish,
  });
  const emit = (): void => {
    const current = status();
    for (const listener of [...state.listeners]) listener(current);
  };
  const events: PlayerBackendEvents = {
    changed: emit,
    ended() {
      state.didJustFinish = true;
      emit();
      state.didJustFinish = false;
    },
  };
  return { status, emit, events };
}

function openWebBackend(
  state: WebPlayerState,
  engine: () => BufferAudioEngine | null,
  events: PlayerBackendEvents,
  next: unknown
): PlayerBackend {
  const url = resolveWebAudioSource(next);
  const buffers = url === null || isOwnClip(url) ? null : engine();
  if (url !== null && buffers !== null) {
    state.element = null;
    return createBufferBackend({
      engine: buffers,
      url,
      volume: state.volumeLevel,
      events,
      loop: state.loop,
    });
  }
  if (state.element === null) {
    state.element = createElementBackend(
      url,
      state.volumeLevel,
      events,
      state.loop
    );
  } else state.element.replace(url);
  return state.element;
}

function createWebPlayer(
  engine: () => BufferAudioEngine | null,
  source: unknown,
  effects: EffectChannel | undefined,
  loop: boolean
): WebPlayer {
  const state: WebPlayerState = {
    listeners: new Set<StatusListener>(),
    loop,
    didJustFinish: false,
    volumeLevel: 1,
    element: null,
  };
  const { status, emit, events } = createStatusEmitter(state, () => backend);
  let backend = openWebBackend(state, engine, events, source);

  return {
    get volume() {
      return state.volumeLevel;
    },
    set volume(value: number) {
      state.volumeLevel = Math.min(1, Math.max(0, value));
      backend.setVolume(state.volumeLevel);
    },
    play() {
      state.didJustFinish = false;
      return effects === undefined ? backend.play() : effects.play(backend);
    },
    pause() {
      effects?.release(backend);
      backend.pause();
    },
    seekTo(seconds: number) {
      backend.seekTo(seconds);
      return Promise.resolve();
    },
    replace(next: unknown) {
      state.didJustFinish = false;
      const previous = backend;
      effects?.release(previous);
      backend = openWebBackend(state, engine, events, next);
      if (previous === backend) return;
      previous.dispose();
      emit();
    },
    remove() {
      effects?.release(backend);
      backend.dispose();
      state.listeners.clear();
    },
    __status: status,
    __listeners: state.listeners,
  };
}

const AUDIO_CONTEXT_METHODS = [
  'resume',
  'createBufferSource',
  'createGain',
  'decodeAudioData',
] as const;

function hasMethods(value: object, names: readonly string[]): boolean {
  return names.every(
    (name) => name in value && typeof Reflect.get(value, name) === 'function'
  );
}

function isAudioContextLike(value: unknown): value is AudioContextLike {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'state' in value &&
    'currentTime' in value &&
    'destination' in value &&
    hasMethods(value, AUDIO_CONTEXT_METHODS)
  );
}

function createPageContext(): AudioContextLike | null {
  const scope: {
    readonly AudioContext?: unknown;
    readonly webkitAudioContext?: unknown;
  } = globalThis;
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  const instance: unknown = Reflect.construct(Ctor, []);
  return isAudioContextLike(instance) ? instance : null;
}

export type WebAudioPlaybackOptions = {
  readonly fetch: (url: string) => Promise<Response>;
  readonly now: () => number;
  readonly context?: AudioContextLike | null;
  readonly shown?: () => boolean;
};

function whenShown(
  channel: EffectChannel | undefined,
  shown: () => boolean
): EffectChannel | undefined {
  if (channel === undefined) return undefined;
  return {
    ...channel,
    play: (next) => (shown() ? channel.play(next) : undefined),
  };
}

function pageIsShown(): boolean {
  return (
    typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );
}

function createEngineAccessor(
  options: WebAudioPlaybackOptions
): () => BufferAudioEngine | null {
  let context = options.context;
  return () => {
    if (context === undefined) context = createPageContext();
    if (context === null) return null;
    return {
      context,
      async load(url) {
        const response = await options.fetch(url);
        if (!response.ok) throw new Error(`sound ${url}: ${response.status}`);
        return response.arrayBuffer();
      },
      now: options.now,
    };
  };
}

function webPlayerOf(
  players: WeakMap<AudioPlayerHandle, WebPlayer>,
  player: AudioPlayerHandle
): WebPlayer {
  const found = players.get(player);
  if (found === undefined) {
    throw new Error('expected web audio player to be present');
  }
  return found;
}

export function createWebAudioPlaybackPort(
  options: WebAudioPlaybackOptions
): AudioPlaybackPort {
  const engine = createEngineAccessor(options);
  const effects = createEffectChannel();
  const music = createEffectChannel();
  const players = new WeakMap<AudioPlayerHandle, WebPlayer>();
  const shown = options.shown ?? pageIsShown;
  return {
    createPlayer: (source, kind) => {
      const channel =
        kind === 'speech' ? undefined : kind === 'music' ? music : effects;
      const player = createWebPlayer(
        engine,
        source,
        kind === 'music' ? channel : whenShown(channel, shown),
        kind === 'music'
      );
      players.set(player, player);
      return player;
    },
    getStatus: (player) => webPlayerOf(players, player).__status(),
    subscribeStatus(player, listener) {
      const listeners = webPlayerOf(players, player).__listeners;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
