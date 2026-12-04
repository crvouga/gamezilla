import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';

type Timers = Session['ports']['timers'];
type Clock = Session['ports']['clock'];
type Handle = {
  inner: unknown;
  live: boolean;
  readonly due: number;
  readonly ms: number;
  readonly rearm: (ms: number) => void;
};
type ArmTimer = (handle: Handle, fn: () => void, ms: number) => void;

export type TimerLateness = { fired: number; totalMs: number; maxMs: number };

export type TimerProbe = {
  readonly timers: Timers;
  readonly outstanding: () => number;
  readonly stall: (ms: number) => void;
  readonly stalledUntil: () => number;
  readonly lateness: () => TimerLateness;
  readonly resetLateness: () => void;
  readonly nextDueOf: (ms: number) => number | null;
};

type ProbeState = {
  readonly live: Set<Handle>;
  stalledUntil: number;
  lateness: TimerLateness;
};

function noLateness(): TimerLateness {
  return { fired: 0, totalMs: 0, maxMs: 0 };
}

function newProbeState(): ProbeState {
  return {
    live: new Set(),
    stalledUntil: Number.NEGATIVE_INFINITY,
    lateness: noLateness(),
  };
}

function recordFiring(state: ProbeState, late: number): void {
  state.lateness = {
    fired: state.lateness.fired + 1,
    totalMs: state.lateness.totalMs + late,
    maxMs: Math.max(state.lateness.maxMs, late),
  };
}

function armTimer(clock: Clock, inner: Timers, state: ProbeState): ArmTimer {
  return (handle, fn, ms) => {
    handle.inner = inner.setTimeout(() => {
      if (!handle.live) return;
      const now = clock.now();
      if (now < state.stalledUntil) {
        handle.rearm(state.stalledUntil - now);
        return;
      }
      handle.live = false;
      state.live.delete(handle);
      recordFiring(state, Math.max(0, now - handle.due));
      fn();
    }, ms);
  };
}

type ProbeContext = {
  readonly clock: Clock;
  readonly arm: ArmTimer;
  readonly state: ProbeState;
};

function startTimer(context: ProbeContext, fn: () => void, ms: number): Handle {
  const { clock, arm, state } = context;
  const handle: Handle = {
    inner: null,
    live: true,
    due: clock.now() + Math.max(0, ms),
    ms,
    rearm: (remaining) => arm(handle, fn, remaining),
  };
  state.live.add(handle);
  arm(handle, fn, ms);
  return handle;
}

function clearTimer(state: ProbeState, inner: Timers, value: unknown): void {
  const handle = [...state.live].find((live) => live === value);
  if (handle === undefined) return;
  handle.live = false;
  state.live.delete(handle);
  inner.clearTimeout(handle.inner);
}

function stallProbe(state: ProbeState, clock: Clock, ms: number): void {
  if (!Number.isFinite(ms) || ms <= 0)
    throw new Error('a stall lasts a positive number of milliseconds');
  state.stalledUntil = Math.max(state.stalledUntil, clock.now() + ms);
}

function nextDueAt(live: ReadonlySet<Handle>, ms: number): number | null {
  let due: number | null = null;
  for (const handle of live)
    if (handle.ms === ms && (due === null || handle.due < due))
      due = handle.due;
  return due;
}

function probeTimers(clock: Clock, inner: Timers, state: ProbeState): Timers {
  const context: ProbeContext = {
    clock,
    arm: armTimer(clock, inner, state),
    state,
  };
  return {
    setTimeout: (fn: () => void, ms: number): unknown =>
      startTimer(context, fn, ms),
    clearTimeout: (value: unknown) => clearTimer(state, inner, value),
    setInterval: () => {
      throw new Error('the timer probe supports one-shot timers only');
    },
    clearInterval: (value: unknown) => clearTimer(state, inner, value),
  };
}

export function timerProbe(clock: Clock, inner: Timers): TimerProbe {
  const state = newProbeState();
  return {
    timers: probeTimers(clock, inner, state),
    outstanding: () => state.live.size,
    stall: (ms) => stallProbe(state, clock, ms),
    stalledUntil: () => state.stalledUntil,
    lateness: () => ({ ...state.lateness }),
    resetLateness: () => {
      state.lateness = noLateness();
    },
    nextDueOf: (ms) => nextDueAt(state.live, ms),
  };
}
