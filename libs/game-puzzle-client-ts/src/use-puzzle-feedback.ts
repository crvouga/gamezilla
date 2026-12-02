import { useHaptics } from '@pkgs/device-client-ts/solid';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { PuzzleFeedback } from './puzzle-client';

export function usePuzzleFeedback(): PuzzleFeedback {
  const haptics = useHaptics();
  const cues = useGameCuePort();
  return {
    onCorrectMove: () => cues.play('puzzle-correct'),
    onWrongMove: () => {
      cues.play('puzzle-wrong');
      haptics.error();
    },
    onSolved: () => {
      cues.play('puzzle-solved');
      haptics.success();
    },
    onRatingComplete: (delta) => {
      if (delta > 0) cues.play('rating-gain');
      if (delta < 0) cues.play('rating-loss');
    },
  };
}
