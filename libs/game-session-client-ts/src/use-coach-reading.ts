import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  GameCoach,
  GameReviewer,
  MoveVerdict,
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
};

export type CoachReading = {
  readonly total: number;
  readonly verdicts: readonly MoveVerdict[];
};

const READ_EVERY_MS = 1;

type Timers = ReturnType<typeof useTimers>;

export function readInTurns(
  timers: Timers,
  reviewer: GameReviewer,
  onVerdict: (verdict: MoveVerdict) => void
): () => void {
  const handle = timers.setInterval(() => {
    if (!reviewer.think()) return;
    const verdict = reviewer.next();
    if (verdict === null) timers.clearInterval(handle);
    else onVerdict(verdict);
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
  const [unread, setUnread] = createSignal(false);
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
    setUnread(false);
    if (found === null) return undefined;
    let stop = (): void => undefined;
    let left = false;
    const begin = (coach: GameCoach): void => {
      if (left) return;
      const read = () => readInTurns(timers, coach.review(found.reviewed), add);
      stop = readAfter(timers, untrack(startAfterMs), read);
    };
    found.load().then(begin, () => setUnread(true));
    return () => {
      left = true;
      stop();
    };
  });
  return createMemo(() => {
    const found = wanted();
    return found === null || unread()
      ? null
      : { total: found.reviewed.moves.length, verdicts: verdicts() };
  });
}
