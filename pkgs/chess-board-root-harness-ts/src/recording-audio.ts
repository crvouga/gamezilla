import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import type {
  AudioPlaybackPort,
  AudioPlayerHandle,
  AudioPlayerStatus,
} from '@pkgs/sounds-shared-ts/ports';
import { type Accessor, createSignal } from 'solid-js';

const IDLE: AudioPlayerStatus = {
  playing: false,
  isLoaded: true,
  duration: 1,
  currentTime: 0,
  didJustFinish: false,
};

function soundName(source: unknown): string {
  for (const [name, url] of Object.entries(chessSoundUrls)) {
    if (url === source) return name;
  }
  return String(source);
}

export type RecordingAudio = {
  readonly port: AudioPlaybackPort;
  readonly played: Accessor<readonly string[]>;
  readonly clear: () => void;
};

export function createRecordingAudio(): RecordingAudio {
  const [played, setPlayed] = createSignal<readonly string[]>([]);
  const port: AudioPlaybackPort = {
    createPlayer(source) {
      const name = soundName(source);
      const player: AudioPlayerHandle = {
        volume: 1,
        play() {
          setPlayed((prev) => [...prev, name]);
        },
        pause: () => undefined,
        seekTo: () => Promise.resolve(),
        replace: () => undefined,
        remove: () => undefined,
      };
      return player;
    },
    getStatus() {
      return IDLE;
    },
    subscribeStatus(_player, listener) {
      listener(IDLE);
      return () => undefined;
    },
    setAudioModeAsync: () => Promise.resolve(),
  };
  return { port, played, clear: () => setPlayed([]) };
}
