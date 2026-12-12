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

export function reviewQuery(
  verdict: MoveVerdict,
  sides: readonly CoachReviewSide[]
) {
  const viewer = sides.find((side) => side.you);
  const player = viewer?.side === verdict.side;
  return {
    concept: 'moveReviewed',
    perspective: viewer ? (player ? 'player' : 'opponent') : 'spectator',
    mistake: isRegretted(verdict.grade),
    missedMate: verdict.remarks.some((r) => r.topic === 'slip missed mate'),
    missedCapture: verdict.remarks.some((r) => r.topic === 'slip free piece'),
  } as const;
}

export function currentReviewQuery(
  game: string,
  ply: number,
  review: CoachReview | null
) {
  if (!review || game !== review.id) return null;
  const verdict = review.verdicts[ply - 1];
  if (!verdict || verdict.ply !== ply || !isNotable(verdict.grade)) return null;
  return reviewQuery(verdict, review.sides);
}

function useReviewSpeech(
  id: Accessor<string>,
  review: Accessor<CoachReview | null>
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
      const query = currentReviewQuery(game, verdict.ply, review());
      if (!query) return;
      visited.add(key);
      say(query);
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
  const speak = useReviewSpeech(id, review);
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
