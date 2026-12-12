export type AudioPlayerHandle = {
  volume: number;
  play: () => void | Promise<void>;
  pause: () => void;
  seekTo: (seconds: number) => Promise<void>;
  replace: (source: unknown) => void;
  remove: () => void;
};

export type AudioPlayerStatus = {
  readonly playing: boolean;
  readonly isLoaded: boolean;
  readonly duration: number;
  readonly currentTime: number;
  readonly didJustFinish: boolean;
};

export type AudioPlayerKind = 'effect' | 'speech' | 'music';

export type AudioPlaybackPort = {
  readonly createPlayer: (
    source?: unknown,
    kind?: AudioPlayerKind
  ) => AudioPlayerHandle;
  readonly getStatus: (player: AudioPlayerHandle) => AudioPlayerStatus;
  readonly subscribeStatus: (
    player: AudioPlayerHandle,
    listener: (status: AudioPlayerStatus) => void
  ) => () => void;
  readonly setAudioModeAsync?: (mode: unknown) => Promise<void>;
  readonly canPlayCues?: () => boolean;
};
