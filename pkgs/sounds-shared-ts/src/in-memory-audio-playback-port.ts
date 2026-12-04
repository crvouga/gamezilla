import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
  AudioPlayerStatus,
} from './ports';

type MemPlayer = AudioPlayerHandle & {
  readonly __status: { current: AudioPlayerStatus };
  __source: unknown;
  readonly __listeners: Set<(s: AudioPlayerStatus) => void>;
};

export type InMemoryAudioPlaybackPort = AudioPlaybackPort & {
  readonly players: () => readonly AudioPlayerHandle[];
  readonly playedSources: () => readonly unknown[];
  readonly failNext: () => void;
  readonly failNextMatching: (match: (source: unknown) => boolean) => void;
  readonly failures: () => number;
  readonly getSource: (player: AudioPlayerHandle) => unknown;
  readonly setStatus: (
    player: AudioPlayerHandle,
    patch: Partial<AudioPlayerStatus>
  ) => void;
};

function emit(player: MemPlayer): void {
  for (const listener of [...player.__listeners]) {
    listener(player.__status.current);
  }
}

function createMemoryPlayer(source: unknown, played: unknown[]): MemPlayer {
  const status: { current: AudioPlayerStatus } = {
    current: {
      playing: false,
      isLoaded: true,
      duration: 1,
      currentTime: 0,
      didJustFinish: false,
    },
  };
  const listeners = new Set<(s: AudioPlayerStatus) => void>();
  const player: MemPlayer = {
    volume: 1,
    __source: source,
    __status: status,
    __listeners: listeners,
    play() {
      played.push(player.__source);
      status.current = {
        ...status.current,
        playing: true,
        didJustFinish: false,
      };
      emit(player);
    },
    pause() {
      status.current = { ...status.current, playing: false };
      emit(player);
    },
    async seekTo(seconds) {
      status.current = { ...status.current, currentTime: seconds };
      emit(player);
    },
    replace(source) {
      player.__source = source;
      status.current = {
        ...status.current,
        currentTime: 0,
        didJustFinish: false,
      };
      emit(player);
    },
    remove() {
      status.current = {
        playing: false,
        isLoaded: false,
        duration: 0,
        currentTime: 0,
        didJustFinish: false,
      };
      emit(player);
    },
  };
  return player;
}

function knownMemPlayer(
  known: ReadonlyMap<AudioPlayerHandle, MemPlayer>,
  player: AudioPlayerHandle
): MemPlayer {
  const found = known.get(player);
  if (found === undefined) {
    throw new Error('expected in-memory audio player to be present');
  }
  return found;
}

export function createInMemoryAudioPlaybackPort(): InMemoryAudioPlaybackPort {
  const created: MemPlayer[] = [];
  const known = new Map<AudioPlayerHandle, MemPlayer>();
  const played: unknown[] = [];
  let failWhen: ((source: unknown) => boolean) | null = null;
  let failures = 0;
  const memOf = (player: AudioPlayerHandle): MemPlayer =>
    knownMemPlayer(known, player);

  return {
    createPlayer(source) {
      if (failWhen?.(source)) {
        failWhen = null;
        failures++;
        throw new Error('in-memory audio: failNext');
      }
      const player = createMemoryPlayer(source, played);
      created.push(player);
      known.set(player, player);
      return player;
    },
    getStatus(player) {
      return memOf(player).__status.current;
    },
    subscribeStatus(player, listener) {
      const mem = memOf(player);
      mem.__listeners.add(listener);
      listener(mem.__status.current);
      return () => {
        mem.__listeners.delete(listener);
      };
    },
    async setAudioModeAsync() {
      return undefined;
    },
    players() {
      return created;
    },
    playedSources() {
      return [...played];
    },
    failNext() {
      failWhen = () => true;
    },
    failNextMatching(match) {
      failWhen = match;
    },
    failures: () => failures,
    getSource(player) {
      return memOf(player).__source;
    },
    setStatus(player, patch) {
      const mem = memOf(player);
      mem.__status.current = { ...mem.__status.current, ...patch };
      emit(mem);
    },
  };
}
