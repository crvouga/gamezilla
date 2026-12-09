import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  type ParentProps,
} from 'solid-js';

export type FramePort = {
  readonly request: (callback: (timestampMs: number) => void) => number;
  readonly cancel: (handle: number) => void;
};

export type VisibilityPort = {
  readonly isVisible: () => boolean;
  readonly subscribe: (onChange: () => void) => () => void;
};

export type ClockContextValue = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly frame?: FramePort | undefined;
  readonly visibility?: VisibilityPort | undefined;
};

const ClockContext = defineContext<ClockContextValue>('Clock');

export type ClockProviderProps = ParentProps<ClockContextValue>;

/**
 * Injects {@link Clock} + {@link Timers} for the Solid tree.
 * Both are required — construct wall/harness clocks at a composition root.
 */
export function ClockProvider(props: ClockProviderProps): JSX.Element {
  return (
    <ClockContext.Provider value={props}>
      {props.children}
    </ClockContext.Provider>
  );
}

export function useClockContext(): ClockContextValue {
  return ClockContext.use();
}

export function useClock(): Clock {
  return ClockContext.use().clock;
}

export function useTimers(): Timers {
  return ClockContext.use().timers;
}

export function useOptionalTimers(): Timers | undefined {
  return ClockContext.useOptional()?.timers;
}

export function useOptionalFramePort(): FramePort | undefined {
  return ClockContext.useOptional()?.frame;
}

export function useOptionalVisibilityPort(): VisibilityPort | undefined {
  return ClockContext.useOptional()?.visibility;
}

export function createTimedValue<T>(
  compute: (nowMs: number) => T,
  changesAt: (value: T, nowMs: number) => number | null
): Accessor<T> {
  const clock = useClock();
  const timers = useTimers();
  const [tick, setTick] = createSignal(0);
  const reading = createMemo(() => {
    tick();
    const nowMs = clock.now();
    const value = compute(nowMs);
    return { value, nowMs, at: changesAt(value, nowMs) };
  });
  createEffect(reading, ({ at, nowMs }) => {
    if (at === null) return;
    const handle = timers.setTimeout(
      () => setTick((n) => n + 1),
      Math.max(0, at - nowMs)
    );
    return () => timers.clearTimeout(handle);
  });
  return () => reading().value;
}
