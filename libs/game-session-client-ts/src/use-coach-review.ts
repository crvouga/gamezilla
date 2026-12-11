import type { MoveVerdict } from '@pkgs/turn-game-shared-ts/game-coach';
import { type Accessor, createMemo, createSignal } from 'solid-js';
import type { CoachReview, CoachReviewSide } from './coach-review-view';
import type { CoachReading } from './use-coach-reading';

type Pointed = {
  readonly ply: number;
  readonly action: string;
  readonly label: string;
};

export function useCoachReview(
  reading: Accessor<CoachReading | null>,
  id: Accessor<string>,
  sides: Accessor<readonly CoachReviewSide[]>,
  seek: (ply: number) => void
) {
  const [pointed, setPointed] = createSignal<Pointed | null>(null);
  const point = (verdict: MoveVerdict | null): void => {
    const better = verdict?.better ?? null;
    if (verdict === null || better === null) return;
    const ply = verdict.ply - 1;
    setPointed({ ply, action: better.action, label: better.label });
    seek(ply);
  };
  const review = createMemo((): CoachReview | null => {
    const known = reading();
    return known === null
      ? null
      : {
          ...known,
          id: id(),
          sides: sides(),
          pointed: pointed(),
          onPoint: point,
        };
  });
  return {
    review,
    pointed: (ply: number): string | null => {
      const shown = pointed();
      return shown?.ply === ply ? shown.action : null;
    },
    seek: (ply: number): void => {
      setPointed(null);
      seek(ply);
    },
  };
}
