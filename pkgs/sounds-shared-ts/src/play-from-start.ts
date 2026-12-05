import { recordAudioFailure } from './audio-failure';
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

function pauseBeforeRestart(player: PlayableAudioPlayer): void {
  try {
    player.pause?.();
  } catch (error) {
    recordAudioFailure('pause before restart', error);
  }
}

async function seekToStart(player: PlayableAudioPlayer): Promise<void> {
  try {
    await player.seekTo(0);
  } catch (error) {
    recordAudioFailure('seek to start', error);
  }
}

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
          pauseBeforeRestart(player);
          await seekToStart(player);
          if (myGen !== generation) return;
          playAudioOrIgnoreAutoplayBlock(() => getPlayer().play());
        } catch (error) {
          recordAudioFailure('play from start', error);
        }
      })();
    },
  };
}
