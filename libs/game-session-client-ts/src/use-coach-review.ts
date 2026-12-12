import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import {
  isNotable,
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import { type Accessor, createMemo, createSignal, onCleanup } from 'solid-js';
import type { CoachReview, CoachReviewSide } from './coach-review-view';
import type { CoachReading } from './use-coach-reading';

type Pointed = {
  readonly ply: number;
  readonly action: string;
  readonly label: string;
  readonly reason: string;
};

export function reviewCue(
  verdict: MoveVerdict,
  sides: readonly CoachReviewSide[]
) {
  const viewer = sides.find((side) => side.you);
  if (!viewer) return 'review';
  if (viewer.side !== verdict.side) return 'reviewOpponent';
  if (!isRegretted(verdict.grade)) return 'reviewStrong';
  if (verdict.remarks.some((r) => r.topic === 'slip missed mate'))
    return 'reviewMate';
  if (verdict.remarks.some((r) => r.topic === 'slip free piece'))
    return 'reviewCapture';
  return 'reviewAlternative';
}

function useReviewSpeech(
  id: Accessor<string>,
  sides: Accessor<readonly CoachReviewSide[]>
) {
  const say = useCoachCue(id);
  const timers = useOptionalTimers();
  const visited = new Set<string>();
  let cancel = () => {};
  onCleanup(() => cancel());
  return (verdict?: MoveVerdict) => {
    cancel();
    if (!timers || !verdict || !isNotable(verdict.grade)) return;
    const game = id();
    const key = `${game}:${verdict.ply}`;
    if (visited.has(key)) return;
    const handle = timers.setTimeout(() => {
      if (game !== id()) return;
      visited.add(key);
      say(reviewCue(verdict, sides()));
    }, 450);
    cancel = () => timers.clearTimeout(handle);
  };
}

export function useCoachReview(
  reading: Accessor<CoachReading | null>,
  id: Accessor<string>,
  sides: Accessor<readonly CoachReviewSide[]>,
  seek: (ply: number) => void
) {
  const speak = useReviewSpeech(id, sides);
  const [pointed, setPointed] = createSignal<Pointed | null>(null);
  const point = (verdict: MoveVerdict | null): void => {
    const better = verdict?.better ?? null;
    if (verdict === null || better === null) return;
    const ply = verdict.ply - 1;
    speak();
    setPointed({ ...better, ply });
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
      const verdict = reading()?.verdicts[ply - 1];
      speak(verdict);
      setPointed(null);
      seek(ply);
    },
  };
}
