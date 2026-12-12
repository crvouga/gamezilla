import { useHaptics } from '@pkgs/device-client-ts/solid';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import type { Accessor } from 'solid-js';
import type { PuzzleFeedback } from './puzzle-client';

export function usePuzzleFeedback(puzzleId?: Accessor<string>): PuzzleFeedback {
  const say = useCoachCue(puzzleId);
  const haptics = useHaptics();
  const cues = useGameCuePort();
  return {
    onCorrectMove: () => cues.play('puzzle-correct'),
    onWrongMove: () => {
      cues.play('puzzle-wrong');
      haptics.error();
    },
    onSolved: () => {
      say('puzzle');
      cues.play('puzzle-solved');
      haptics.success();
    },
    onRatingComplete: (delta) => {
      if (delta > 0) cues.play('rating-gain');
      if (delta < 0) cues.play('rating-loss');
    },
  };
}
