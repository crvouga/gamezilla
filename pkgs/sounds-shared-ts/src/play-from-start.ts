import { playAudioOrIgnoreAutoplayBlock } from './safe-audio-play';

export type PlayableAudioPlayer = {
  seekTo: (seconds: number) => Promise<void>;
  play: () => void;
  pause?: () => void;
};

export type PlayFromStartHandle = {
  play: () => void;
  cancel: () => void;
};

export function createPlayFromStart(
  getPlayer: () => PlayableAudioPlayer
): PlayFromStartHandle {
  let generation = 0;
  return {
    cancel: () => {
      generation += 1;
    },
    play: () => {
      const myGen = ++generation;
      const player = getPlayer();
      void (async () => {
        try {
          try {
            player.pause?.();
          } catch {}
          try {
            await player.seekTo(0);
          } catch {}
          if (myGen !== generation) return;
          playAudioOrIgnoreAutoplayBlock(() => getPlayer().play());
        } catch {}
      })();
    },
  };
}
