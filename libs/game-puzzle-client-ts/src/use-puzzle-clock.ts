import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import {
  isPuzzleClockRunning,
  type PuzzleClockStretch,
  puzzleRestingElapsedMs,
  puzzleSpentMs,
  wholeSecondsMs,
} from '@libs/game-puzzle-shared-ts/puzzle-clock';
import { useModeVisit } from '@libs/spaces-client-ts/use-mode-visit';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';

const TICK_MS = 250;

type Stretch = PuzzleClockStretch & { readonly key: string };

export function usePuzzleClock(args: {
  readonly puzzleId: Accessor<string>;
  readonly status: Accessor<PuzzlePlayStatus | 'loading'>;
  readonly startedAtMs: Accessor<number | null>;
  readonly endedAtMs: Accessor<number | null>;
}): {
  elapsedMs: Accessor<number | null>;
  running: Accessor<boolean>;
} {
  const clock = useClock();
  const timers = useTimers();
  const { spent } = useModeVisit();
  const key = createMemo(
    () => `${args.puzzleId()}@${args.startedAtMs() ?? ''}`
  );
  const running = createMemo(
    () =>
      isPuzzleClockRunning(args.status()) &&
      args.startedAtMs() !== null &&
      args.endedAtMs() === null
  );
  const [nowMs, setNowMs] = createSignal(clock.now());
  const [stretch, setStretch] = createSignal<Stretch | null>(null);
  createEffect(
    () => (running() ? key() : null),
    (ticking) => {
      if (ticking === null) return;
      const begun: Stretch = {
        key: ticking,
        bankedMs: spent().get(ticking) ?? 0,
        sinceMs: clock.now(),
      };
      spent().set(ticking, begun.bankedMs);
      setNowMs(begun.sinceMs);
      setStretch(begun);
      const handle = timers.setInterval(() => {
        const now = clock.now();
        spent().set(ticking, puzzleSpentMs(begun, now));
        setNowMs(now);
      }, TICK_MS);
      return () => timers.clearInterval(handle);
    }
  );
  return {
    elapsedMs: createMemo(() => {
      const current = stretch();
      const elapsed =
        running() && current?.key === key()
          ? puzzleSpentMs(current, nowMs())
          : puzzleRestingElapsedMs({
              spentMs: spent().get(key()),
              startedAtMs: args.startedAtMs(),
              endedAtMs: args.endedAtMs(),
            });
      return elapsed === null ? null : wholeSecondsMs(elapsed);
    }),
    running,
  };
}
