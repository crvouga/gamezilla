import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { SimulationSnapshot } from '@pkgs/turn-game-shared-ts/simulation';
import type { FixedStepSimulation } from './simulation-engine';

export type SimulationDriverPorts<S> = {
  readonly clock: Clock;
  readonly timers: Timers;
  readonly snapshotRate: number;
  readonly publish: (snapshot: SimulationSnapshot<S>) => void;
  readonly measure: (sample: {
    durationMs: number;
    delayMs: number;
    droppedTicks: number;
  }) => void;
  readonly onError: (error: unknown) => void;
  readonly enqueue?: (work: () => void) => void;
};

type DriverState = {
  stopped: boolean;
  suspended: boolean;
  previous: number;
  publishAt: number;
  wakeAt: number;
  timer: unknown;
};

/**
 * The timer re-arm chain is carried by `run.wake`, a function value stored in
 * the run context. Keeping the chain in data rather than in named bindings
 * makes the event loop explicit: each tick is armed by the timer port, never
 * by a stack frame of the previous tick.
 */
type DriverRun<S, I> = {
  readonly simulation: FixedStepSimulation<S, I>;
  readonly ports: SimulationDriverPorts<S>;
  readonly interval: number;
  readonly publishInterval: number;
  readonly state: DriverState;
  readonly wake: () => void;
};

function reached(now: number, at: number): boolean {
  return now + 1e-9 + Math.abs(at) * Number.EPSILON * 8 >= at;
}

function assertSnapshotRate(tickRate: number, snapshotRate: number): void {
  if (
    !Number.isFinite(snapshotRate) ||
    snapshotRate <= 0 ||
    snapshotRate > tickRate
  )
    throw new Error(
      'snapshot rate must be positive and no greater than simulation tick rate'
    );
}

/** Returns the next publish deadline when a snapshot is due now, otherwise null. */
function nextPublishAt(
  publishAt: number,
  now: number,
  interval: number,
  publishInterval: number
): number | null {
  const horizon = now + interval / 2;
  if (!reached(horizon, publishAt)) return null;
  const next = publishAt + publishInterval;
  return reached(horizon, next) ? now + publishInterval : next;
}

function advanceSimulation<S, I>(run: DriverRun<S, I>, now: number): void {
  const { simulation, ports, interval, publishInterval, state } = run;
  const elapsed = Math.max(0, now - state.previous);
  const result = simulation.advance(elapsed);
  state.previous = Math.max(state.previous, now);
  const publishAt = nextPublishAt(
    state.publishAt,
    now,
    interval,
    publishInterval
  );
  if (publishAt !== null) {
    ports.publish(simulation.snapshot());
    state.publishAt = publishAt;
  }
  ports.measure({
    durationMs: Math.max(0, ports.clock.now() - now),
    delayMs: Math.max(0, elapsed - interval),
    droppedTicks: result.dropped,
  });
}

function scheduleNext<S, I>(run: DriverRun<S, I>, now: number): void {
  const { ports, interval, state } = run;
  state.wakeAt += interval;
  if (state.wakeAt <= now) state.wakeAt = now + interval;
  const delay = state.wakeAt - now;
  state.timer = ports.timers.setTimeout(
    run.wake,
    Math.abs(delay - interval) < 0.01 ? interval : delay
  );
}

type DriverControls = {
  readonly stop: () => void;
  readonly resetElapsed: () => void;
  readonly suspend: () => void;
  readonly resume: () => void;
};

function driverControls<S, I>(
  run: DriverRun<S, I>,
  stop: () => void
): DriverControls {
  const { ports, interval, publishInterval, state, wake } = run;
  return {
    stop,
    suspend: () => {
      state.suspended = true;
      ports.timers.clearTimeout(state.timer);
    },
    resume: () => {
      if (!state.suspended || state.stopped) return;
      state.suspended = false;
      const resumedAt = ports.clock.now();
      state.previous = resumedAt;
      state.publishAt = resumedAt + publishInterval;
      state.wakeAt = resumedAt + interval;
      state.timer = ports.timers.setTimeout(wake, interval);
    },
    resetElapsed: () => {
      state.previous = ports.clock.now();
    },
  };
}

export function driveSimulation<S, I>(
  simulation: FixedStepSimulation<S, I>,
  ports: SimulationDriverPorts<S>
): DriverControls {
  assertSnapshotRate(simulation.options.tickRate, ports.snapshotRate);
  const interval = 1000 / simulation.options.tickRate;
  const publishInterval = 1000 / ports.snapshotRate;
  const start = ports.clock.now();
  const state: DriverState = {
    stopped: false,
    suspended: false,
    previous: start,
    publishAt: start + publishInterval,
    wakeAt: start + interval,
    timer: undefined,
  };
  const stop = () => {
    state.stopped = true;
    ports.timers.clearTimeout(state.timer);
  };
  const execute = () => {
    if (state.stopped || state.suspended) return;
    const now = ports.clock.now();
    try {
      advanceSimulation(run, now);
      if (!state.stopped && !state.suspended)
        scheduleNext(run, ports.clock.now());
    } catch (error) {
      stop();
      ports.onError(error);
    }
  };
  const wake = () =>
    ports.enqueue === undefined ? execute() : ports.enqueue(execute);
  const run: DriverRun<S, I> = {
    simulation,
    ports,
    interval,
    publishInterval,
    state,
    wake,
  };
  state.timer = ports.timers.setTimeout(wake, interval);
  return driverControls(run, stop);
}
