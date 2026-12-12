import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  isPuzzleClockRunning,
  puzzleElapsedMs,
  wholeSecondsMs,
} from '@libs/game-puzzle-shared-ts/puzzle-clock';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';

const TICK_MS = 250;

export function usePuzzleClock(args: {
  readonly status: Accessor<PuzzlePlayStatus | 'loading'>;
  readonly startedAtMs: Accessor<number | null>;
  readonly endedAtMs: Accessor<number | null>;
}): {
  elapsedMs: Accessor<number | null>;
  running: Accessor<boolean>;
} {
  const clock = useClock();
  const timers = useTimers();
  const running = createMemo(
    () =>
      isPuzzleClockRunning(args.status()) &&
      args.startedAtMs() !== null &&
      args.endedAtMs() === null
  );
  const [nowMs, setNowMs] = createSignal((): number => {
    running();
    return clock.now();
  });
  createEffect(running, (ticking) => {
    if (!ticking) return;
    const handle = timers.setInterval(() => setNowMs(clock.now()), TICK_MS);
    return () => timers.clearInterval(handle);
  });
  return {
    elapsedMs: createMemo(() => {
      const elapsed = puzzleElapsedMs({
        startedAtMs: args.startedAtMs(),
        endedAtMs: args.endedAtMs(),
        nowMs: nowMs(),
      });
      return elapsed === null ? null : wholeSecondsMs(elapsed);
    }),
    running,
  };
}
