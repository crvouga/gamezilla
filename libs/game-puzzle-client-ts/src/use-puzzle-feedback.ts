import { useHaptics } from '@pkgs/device-client-ts/solid';
import type { PuzzleFeedback } from './puzzle-client';
import { usePuzzleGame } from './puzzle-game-context';

const SILENT: PuzzleFeedback = {
  onCorrectMove: () => {},
  onWrongMove: () => {},
  onSolved: () => {},
  onRatingComplete: () => {},
};

export function usePuzzleFeedback(): PuzzleFeedback {
  const { client } = usePuzzleGame();
  const haptics = useHaptics();
  const sounds = client.useFeedback?.() ?? SILENT;
  return {
    onCorrectMove: sounds.onCorrectMove,
    onWrongMove: () => {
      sounds.onWrongMove();
      haptics.error();
    },
    onSolved: () => {
      sounds.onSolved();
      haptics.success();
    },
    onRatingComplete: sounds.onRatingComplete,
  };
}
