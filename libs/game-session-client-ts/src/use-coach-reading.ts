import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  CoachWords,
  GameCoach,
  GameReviewer,
  MoveVerdict,
  ReviewedOutcome,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type {
  GameSide,
  RecordedMove,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';

export type ReviewedGame = {
  readonly id: string;
  readonly position: string;
  readonly moves: readonly RecordedMove[];
  readonly viewer: GameSide | null;
  readonly outcome: ReviewedOutcome | null;
};

export type CoachReading = {
  readonly total: number;
  readonly verdicts: readonly MoveVerdict[];
  readonly summary: CoachWords;
};

const READ_EVERY_MS = 1;

type Timers = ReturnType<typeof useTimers>;

export function readInTurns(
  timers: Timers,
  reviewer: GameReviewer,
  onVerdict: (verdict: MoveVerdict) => void,
  onRead: () => void = () => undefined
): () => void {
  const handle = timers.setInterval(() => {
    if (!reviewer.think()) return;
    const verdict = reviewer.next();
    if (verdict !== null) {
      onVerdict(verdict);
      return;
    }
    timers.clearInterval(handle);
    onRead();
  }, READ_EVERY_MS);
  return () => timers.clearInterval(handle);
}

export function readAfter(
  timers: Timers,
  delayMs: number,
  read: () => () => void
): () => void {
  let stop = (): void => undefined;
  const handle = timers.setTimeout(() => {
    stop = read();
  }, delayMs);
  return () => {
    timers.clearTimeout(handle);
    stop();
  };
}

function sameGame(a: ReviewedGame | null, b: ReviewedGame | null): boolean {
  return a?.id === b?.id && a?.moves.length === b?.moves.length;
}

export function useCoachReading(
  game: Accessor<ReviewedGame | null>,
  startAfterMs: Accessor<number> = () => 0
): Accessor<CoachReading | null> {
  const timers = useTimers();
  const presentation = useGamePresentation();
  const subject = createMemo(game, { equals: sameGame });
  const [verdicts, setVerdicts] = createSignal<readonly MoveVerdict[]>([]);
  const [coach, setCoach] = createSignal<GameCoach | null>(null);
  const wanted = createMemo(() => {
    const reviewed = subject();
    if (reviewed === null || reviewed.moves.length === 0) return null;
    const load = presentation(reviewed.position).coach;
    return load === undefined ? null : { reviewed, load };
  });
  const add = (verdict: MoveVerdict): void => {
    setVerdicts((known) => [...known, verdict]);
  };
  createEffect(wanted, (found) => {
    setVerdicts([]);
    setCoach(null);
    if (found === null) return undefined;
    let stop = (): void => undefined;
    let left = false;
    const begin = (loaded: GameCoach): void => {
      if (left) return;
      setCoach(loaded);
      const read = () =>
        readInTurns(timers, loaded.review(found.reviewed), add);
      stop = readAfter(timers, untrack(startAfterMs), read);
    };
    found.load().then(begin, () => undefined);
    return () => {
      left = true;
      stop();
    };
  });
  return createMemo(() => {
    const found = wanted();
    const loaded = coach();
    if (found === null || loaded === null) return null;
    const { id, moves, viewer, outcome } = found.reviewed;
    const read = verdicts();
    return {
      total: moves.length,
      verdicts: read,
      summary:
        read.length < moves.length
          ? loaded.reading(id)
          : loaded.recap({ id, viewer, outcome, verdicts: read }),
    };
  });
}
