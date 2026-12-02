import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SimulationInterpolation } from '@pkgs/turn-game-shared-ts/simulation';
import { simulationInteger } from '@pkgs/turn-game-shared-ts/simulation';

export type InterpolationFrame<S> = {
  readonly tick: number;
  readonly state: S;
};

export class SnapshotInterpolation<S> {
  private frames: InterpolationFrame<S>[] = [];

  constructor(
    private readonly interpolate: SimulationInterpolation<S>,
    private readonly capacity: number
  ) {
    if (!simulationInteger(capacity, 2))
      throw new Error('interpolation capacity must be at least two');
  }

  push(frame: InterpolationFrame<S>): boolean {
    if (!simulationInteger(frame.tick, 0))
      throw new Error('invalid interpolation tick');
    const latest = this.frames.at(-1);
    if (latest !== undefined && frame.tick <= latest.tick) return false;
    this.frames.push(frame);
    if (this.frames.length > this.capacity) this.frames.shift();
    return true;
  }

  sample(tick: number): S | null {
    if (!Number.isFinite(tick)) throw new Error('invalid presentation tick');
    const first = this.frames[0];
    if (first === undefined) return null;
    if (tick <= first.tick) return first.state;
    for (let index = 1; index < this.frames.length; index++) {
      const before = present(this.frames[index - 1], 'this.frames[index - 1]');
      const after = present(this.frames[index], 'this.frames[index]');
      if (tick <= after.tick)
        return this.interpolate(
          before.state,
          after.state,
          (tick - before.tick) / (after.tick - before.tick)
        );
    }
    return present(this.frames.at(-1), 'this.frames.at(-1)').state;
  }

  reset(): void {
    this.frames = [];
  }
}

const WINDOW = 32;
const JITTER_OUTLIERS = 2;
const FRAME_SLACK_MS = 8;
const MAX_DRIFT = 0.1;
const STALE_MS = 1000;
const CONVERGE_TICKS = 20;

type PlaybackState = {
  count: number;
  next: number;
  baseMs: number;
  jitterMs: number;
  latestTick: number;
  arrivedAt: number;
  tick: number;
  sampledAt: number;
  snapped: number;
};

type PlaybackContext = {
  readonly intervalMs: number;
  readonly publicationMs: number;
  readonly snapAfterTicks: number;
  readonly offsets: Float64Array;
  readonly scratch: Float64Array;
  readonly clock: PlaybackState;
};

function createPlaybackState(): PlaybackState {
  return {
    count: 0,
    next: 0,
    baseMs: 0,
    jitterMs: 0,
    latestTick: -1,
    arrivedAt: Number.NaN,
    tick: Number.NEGATIVE_INFINITY,
    sampledAt: Number.NaN,
    snapped: 0,
  };
}

function bufferMs(context: PlaybackContext): number {
  return context.publicationMs + context.clock.jitterMs + FRAME_SLACK_MS;
}

function authorityTick(context: PlaybackContext, nowMs: number): number {
  return (nowMs - context.clock.baseMs) / context.intervalMs;
}

function restartWindow(clock: PlaybackState): void {
  clock.count = 0;
  clock.next = 0;
}

/** Adds one offset sample to the ring and recomputes the base and jitter from its sorted copy. */
function recordOffset(
  context: PlaybackContext,
  tick: number,
  atMs: number
): void {
  const { clock, offsets, scratch, intervalMs } = context;
  offsets[clock.next] = atMs - tick * intervalMs;
  clock.next = (clock.next + 1) % WINDOW;
  clock.count = Math.min(WINDOW, clock.count + 1);
  const window = scratch.subarray(0, clock.count);
  window.set(offsets.subarray(0, clock.count));
  window.sort();
  clock.baseMs = present(window[0], 'playback offset window');
  clock.jitterMs =
    present(
      window[Math.max(0, clock.count - 1 - JITTER_OUTLIERS)],
      'playback jitter window'
    ) - clock.baseMs;
}

function arrive(context: PlaybackContext, tick: number, atMs: number): void {
  const { clock } = context;
  if (atMs - clock.arrivedAt > STALE_MS) restartWindow(clock);
  clock.arrivedAt = atMs;
  recordOffset(context, tick, atMs);
  clock.latestTick = Math.max(clock.latestTick, tick);
}

function advance(
  context: PlaybackContext,
  nowMs: number,
  target: number
): void {
  const { clock, intervalMs, snapAfterTicks } = context;
  const elapsed = Math.max(0, Math.min(100, nowMs - clock.sampledAt));
  const error = target - clock.tick;
  if (error > snapAfterTicks) {
    clock.tick = target;
    clock.snapped++;
    return;
  }
  const drift = Math.max(
    -MAX_DRIFT,
    Math.min(MAX_DRIFT, error / CONVERGE_TICKS)
  );
  clock.tick += (elapsed / intervalMs) * (1 + drift);
}

function sample(context: PlaybackContext, nowMs: number): number {
  const { clock, intervalMs } = context;
  if (clock.count === 0) return clock.tick;
  const target = authorityTick(context, nowMs) - bufferMs(context) / intervalMs;
  if (Number.isFinite(clock.tick)) advance(context, nowMs, target);
  else clock.tick = target;
  clock.sampledAt = nowMs;
  clock.tick = Math.min(clock.tick, clock.latestTick);
  return clock.tick;
}

function resetPlayback(clock: PlaybackState): void {
  restartWindow(clock);
  clock.latestTick = -1;
  clock.arrivedAt = Number.NaN;
  clock.tick = Number.NEGATIVE_INFINITY;
  clock.sampledAt = Number.NaN;
}

export function createPlaybackClock(timing: {
  readonly tickRate: number;
  readonly snapshotRate: number;
}) {
  const context: PlaybackContext = {
    intervalMs: 1000 / timing.tickRate,
    publicationMs: 1000 / timing.snapshotRate,
    snapAfterTicks: Math.max(
      6,
      Math.ceil((2 * timing.tickRate) / timing.snapshotRate)
    ),
    offsets: new Float64Array(WINDOW),
    scratch: new Float64Array(WINDOW),
    clock: createPlaybackState(),
  };
  return {
    arrive: (tick: number, atMs: number): void => arrive(context, tick, atMs),
    started: (): boolean => context.clock.count > 0,
    authorityTick: (nowMs: number): number => authorityTick(context, nowMs),
    sample: (nowMs: number): number => sample(context, nowMs),
    delayMs: (nowMs: number): number =>
      Number.isFinite(context.clock.tick)
        ? Math.max(
            0,
            (authorityTick(context, nowMs) - context.clock.tick) *
              context.intervalMs
          )
        : 0,
    snaps: (): number => context.clock.snapped,
    reset: (): void => resetPlayback(context.clock),
  };
}

export type PlaybackClock = ReturnType<typeof createPlaybackClock>;
