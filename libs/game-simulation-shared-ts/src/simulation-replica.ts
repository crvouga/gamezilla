import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type RegisteredSimulation,
  simulationInputPolicy,
} from '@pkgs/turn-game-shared-ts/game-simulation';
import { SimulationCommandOutbox } from './simulation-command-outbox';
import { SimulationInputTiming } from './simulation-input-timing';
import {
  createPlaybackClock,
  type PlaybackClock,
  SnapshotInterpolation,
} from './simulation-interpolation';
import {
  type SimulationSnapshotPayload,
  SubmitSimulationInput,
} from './simulation-messages';
import { InputPrediction } from './simulation-prediction';
import {
  type LocalControl,
  projectionFor,
} from './simulation-replica-prediction';
import {
  acceptedSnapshot,
  startsNewPlayback,
} from './simulation-replica-snapshots';

export type SimulationReplicaSample = {
  readonly snapshotAgeMs: number;
  readonly presentationDelayMs: number | null;
  readonly arrivalIntervalMs: number | null;
  readonly playbackSnaps: number;
  readonly resyncs: number;
  readonly inputRenderMs: readonly number[];
  readonly pendingInputs: number;
  readonly reconciled: boolean;
  readonly acknowledgmentMs: readonly number[];
  readonly predictionErrors: readonly number[];
};

type ReconcileContext = {
  readonly snapshot: SimulationSnapshotPayload;
  readonly state: unknown;
  readonly previousTick: number;
};

export class SimulationReplica {
  private latest: SimulationSnapshotPayload | null = null;
  private receivedAt = 0;
  private lastSentAt = -Infinity;
  private lastChangeSentAt = -Infinity;
  private measuredAt = -Infinity;
  private presentationTick = -Infinity;
  private resynchronized = 0;
  private readonly changedAt = new Map<GameSide, number>();
  private inputRenderMs: number[] = [];
  private readonly playback: PlaybackClock;
  private readonly inputTiming;
  private readonly interpolation;
  private readonly controls = new Map<GameSide, LocalControl>();
  private readonly held = new Map<GameSide, unknown>();
  private readonly changed = new Set<GameSide>();
  private heldOn: { readonly epoch: string; readonly paused: boolean } | null =
    null;
  private readonly commands: SimulationCommandOutbox | null;

  constructor(
    private readonly options: {
      readonly simulation: RegisteredSimulation;
      readonly clock: Clock;
      readonly send: (message: Message) => string | null;
      readonly measure: (sample: SimulationReplicaSample) => void;
    }
  ) {
    this.playback = createPlaybackClock(options.simulation.timing);
    this.inputTiming = new SimulationInputTiming(
      Math.min(64, options.simulation.timing.maxQueuedInputs)
    );
    const policy = simulationInputPolicy(options.simulation);
    this.commands =
      policy.mode === 'commands'
        ? new SimulationCommandOutbox(
            Math.min(64, 2 * policy.maxPendingPerPlayer)
          )
        : null;
    this.interpolation = new SnapshotInterpolation<unknown>(
      options.simulation.presentation?.interpolate ??
        ((_before, after) => after),
      8
    );
  }

  receive(message: Message, expectedEpoch: string): boolean {
    const snapshot = acceptedSnapshot(message, expectedEpoch, this.latest);
    if (snapshot === null) return false;
    const state = this.options.simulation.codec.decode(snapshot.state);
    if (state === null) return false;
    const previous = this.latest;
    if (startsNewPlayback(previous, snapshot))
      this.resetForNewPlayback(previous, snapshot);
    const arrivalMs = this.receivedAt;
    this.latest = snapshot;
    this.heldOn = null;
    this.commands?.acknowledge(
      snapshot.acknowledged,
      this.options.simulation.rounds?.current(state)
    );
    this.receivedAt = this.options.clock.now();
    if (!snapshot.paused) this.playback.arrive(snapshot.tick, this.receivedAt);
    this.interpolation.push({ tick: snapshot.tick, state });
    const measures = this.reconcile({
      snapshot,
      state,
      previousTick: previous?.tick ?? -1,
    });
    this.measure(
      previous !== null,
      measures.acknowledgmentMs,
      measures.predictionErrors,
      this.arrivalIntervalMs(previous, snapshot, arrivalMs)
    );
    return true;
  }

  private resetForNewPlayback(
    previous: SimulationSnapshotPayload | null,
    snapshot: SimulationSnapshotPayload
  ): void {
    this.controls.clear();
    this.inputTiming.clear();
    const heldOn = previous ?? this.heldOn;
    if (heldOn?.epoch !== snapshot.epoch || heldOn.paused !== snapshot.paused)
      this.held.clear();
    this.commands?.reset(snapshot.acknowledged);
    this.interpolation.reset();
    this.playback.reset();
    this.presentationTick = -Infinity;
  }

  private arrivalIntervalMs(
    previous: SimulationSnapshotPayload | null,
    snapshot: SimulationSnapshotPayload,
    arrivalMs: number
  ): number | null {
    return previous?.epoch === snapshot.epoch && !snapshot.paused
      ? this.receivedAt - arrivalMs
      : null;
  }

  private reconcile(context: ReconcileContext) {
    const { snapshot, state, previousTick } = context;
    const acknowledgmentMs: number[] = [];
    const predictionErrors: number[] = [];
    if (this.commands !== null)
      for (const side of this.commands.sides())
        acknowledgmentMs.push(...this.acknowledgeSide(side, snapshot));
    for (const [side, control] of this.controls) {
      acknowledgmentMs.push(...this.acknowledgeSide(side, snapshot));
      const error = this.reconcileControl(side, control, {
        snapshot,
        state,
        previousTick,
      });
      if (error !== null) predictionErrors.push(error);
    }
    return { acknowledgmentMs, predictionErrors };
  }

  private acknowledgeSide(
    side: GameSide,
    snapshot: SimulationSnapshotPayload
  ): readonly number[] {
    return this.inputTiming.acknowledge(
      side,
      snapshot.acknowledged[side] ?? 0,
      this.receivedAt
    );
  }

  private reconcileControl(
    side: GameSide,
    control: LocalControl,
    context: ReconcileContext
  ): number | null {
    const { snapshot, state, previousTick } = context;
    const progress = {
      epoch: snapshot.epoch,
      tick: snapshot.tick,
      acknowledged: snapshot.acknowledged[side] ?? 0,
      state,
    };
    const projected = control.prediction.projectedStateAt(progress);
    const accepted = control.prediction.reconcile(progress);
    if (!accepted && snapshot.tick > previousTick)
      control.prediction.reset(progress);
    if (!accepted || projected === null) return null;
    return this.predictionError(projected, state, side);
  }

  private predictionError(
    predicted: unknown,
    authoritative: unknown,
    side: GameSide
  ): number | null {
    const presentation = this.options.simulation.presentation;
    if (
      presentation?.predict === undefined ||
      presentation.predictionError === undefined
    )
      return null;
    const error = presentation.predictionError(predicted, authoritative, side);
    return error !== null && Number.isFinite(error) && error >= 0 && error <= 1
      ? error
      : null;
  }

  control(side: GameSide, input: unknown): boolean {
    const value = this.options.simulation.parseInput(input);
    if (value === null || this.latest === null || this.latest.paused)
      return false;
    if (this.commands !== null) return this.command(side, value);
    const previous = this.held.get(side);
    this.held.set(side, value);
    if (
      previous === undefined ||
      JSON.stringify(previous) !== JSON.stringify(value)
    ) {
      if (!this.changedAt.has(side))
        this.changedAt.set(side, this.options.clock.now());
      this.changed.add(side);
      this.pump();
    }
    return true;
  }

  private command(side: GameSide, value: unknown): boolean {
    const snapshot = present(this.latest, 'this.latest');
    if (this.isStale()) return false;
    const sequence = present(this.commands, 'this.commands').next(
      side,
      snapshot.acknowledged[side]
    );
    if (sequence === null) return false;
    this.inputTiming.record(side, sequence, this.options.clock.now());
    const sent = this.options.send(
      SubmitSimulationInput({
        version: 1,
        epoch: snapshot.epoch,
        playerId: side,
        sequence,
        tick: snapshot.tick,
        value,
      })
    );
    if (sent === null) {
      this.reset();
      return false;
    }
    return true;
  }

  pump(): void {
    const snapshot = this.latest;
    const now = this.options.clock.now();
    const timing = this.options.simulation.timing;
    const refreshMs = 1000 / Math.min(30, timing.tickRate);
    const immediate =
      this.changed.size > 0 && now - this.lastChangeSentAt >= refreshMs;
    if (snapshot === null || !this.mayPump(snapshot, now, immediate, refreshMs))
      return;
    this.lastSentAt = now;
    if (this.changed.size > 0) this.lastChangeSentAt = now;
    const tick = this.inputTick(snapshot, now);
    if (tick - snapshot.tick > timing.maxInputLeadTicks) return;
    for (const [side, value] of this.held)
      this.submit(side, value, tick, this.changed.has(side));
    this.changed.clear();
  }

  private mayPump(
    snapshot: SimulationSnapshotPayload,
    now: number,
    immediate: boolean,
    refreshMs: number
  ): boolean {
    if (
      this.commands !== null ||
      snapshot.paused ||
      now - this.receivedAt > 1000
    )
      return false;
    return immediate || !(now - this.lastSentAt < refreshMs - 1);
  }

  private inputTick(snapshot: SimulationSnapshotPayload, now: number): number {
    const timing = this.options.simulation.timing;
    const current = this.playback.started()
      ? Math.max(snapshot.tick, Math.ceil(this.playback.authorityTick(now)))
      : snapshot.tick +
        Math.ceil(
          (Math.max(0, now - this.receivedAt) * timing.tickRate) / 1000
        );
    return current + 3;
  }

  private submit(
    side: GameSide,
    value: unknown,
    tick: number,
    changed: boolean
  ): void {
    const snapshot = present(this.latest, 'this.latest');
    const control = this.controls.get(side) ?? this.openControl(side, snapshot);
    this.commit(side, control, { value, tick, changed });
  }

  private commit(
    side: GameSide,
    control: LocalControl,
    input: {
      readonly value: unknown;
      readonly tick: number;
      readonly changed: boolean;
    }
  ): void {
    const snapshot = present(this.latest, 'this.latest');
    const supersedes =
      input.changed &&
      input.tick <= control.tick &&
      control.tick > snapshot.tick;
    if (!supersedes && input.tick <= control.tick) return;
    const at = supersedes ? control.tick : input.tick;
    const submitted = control.prediction.submit(input.value, at);
    if (submitted === null) return;
    control.tick = at;
    if (!supersedes) control.submittedAt = this.options.clock.now();
    control.submitted = input.value;
    this.inputTiming.record(side, submitted.sequence, this.options.clock.now());
    const sent = this.options.send(
      SubmitSimulationInput({
        version: 1,
        epoch: snapshot.epoch,
        playerId: side,
        sequence: submitted.sequence,
        tick: at,
        value: input.value,
      })
    );
    if (sent === null) this.reset();
  }

  private openControl(
    side: GameSide,
    snapshot: SimulationSnapshotPayload
  ): LocalControl {
    const state = this.options.simulation.codec.decode(snapshot.state);
    const control: LocalControl = {
      tick: snapshot.tick,
      submittedAt: this.options.clock.now(),
      submitted: undefined,
      base: undefined,
      prediction: new InputPrediction<unknown, unknown>(
        {
          epoch: snapshot.epoch,
          tick: snapshot.tick,
          acknowledged: snapshot.acknowledged[side] ?? 0,
          state,
        },
        projectionFor(this.options.simulation, this.controls, side),
        Math.min(64, this.options.simulation.timing.maxQueuedInputs)
      ),
    };
    this.controls.set(side, control);
    return control;
  }

  sample(): unknown | null {
    const snapshot = this.latest;
    if (snapshot === null) return null;
    const now = this.options.clock.now();
    this.measureIfDue(now);
    this.advancePresentation(snapshot, now);
    let state = this.interpolation.sample(this.presentationTick);
    const merge = this.options.simulation.presentation?.mergeLocal;
    if (merge !== undefined && !snapshot.paused)
      for (const [side, control] of this.controls) {
        state = merge(state, this.local(control, side), side);
        this.recordInputRender(side, now);
      }
    return state;
  }

  private measureIfDue(now: number): void {
    if (now - this.measuredAt < 1000) return;
    this.measuredAt = now;
    this.measure(false);
  }

  private advancePresentation(
    snapshot: SimulationSnapshotPayload,
    now: number
  ): void {
    if (this.commands === null && !snapshot.paused) {
      this.presentationTick = Math.max(
        this.presentationTick,
        this.playback.sample(now)
      );
      return;
    }
    const age = Math.max(0, now - this.receivedAt);
    const tick =
      snapshot.tick +
      (snapshot.paused
        ? 0
        : (age * this.options.simulation.timing.tickRate) / 1000);
    this.presentationTick = Math.max(
      this.presentationTick,
      Math.min(snapshot.tick, tick)
    );
  }

  private recordInputRender(side: GameSide, now: number): void {
    const changed = this.changedAt.get(side);
    if (changed === undefined) return;
    if (this.inputRenderMs.length < 256) this.inputRenderMs.push(now - changed);
    this.changedAt.delete(side);
  }

  private local(control: LocalControl, side: GameSide) {
    const predicted = control.prediction.state();
    const predict = this.options.simulation.presentation?.predict;
    const held = control.submitted;
    if (
      predict === undefined ||
      held === undefined ||
      control.prediction.pendingCount() === 0
    )
      return predicted;
    const timing = this.options.simulation.timing;
    const since = Math.max(
      0,
      Math.min(
        1000 / Math.min(30, timing.tickRate),
        this.options.clock.now() - control.submittedAt
      )
    );
    return predict(control.base ?? predicted, side, held, since);
  }

  isPaused(): boolean {
    return this.latest?.paused ?? true;
  }
  isStale(): boolean {
    return (
      this.latest === null || this.options.clock.now() - this.receivedAt > 1000
    );
  }
  release(): void {
    this.held.clear();
    this.changed.clear();
  }
  reset(): void {
    this.forget();
    this.held.clear();
    this.heldOn = null;
  }

  resynchronize(): void {
    this.resynchronized++;
    if (this.latest !== null)
      this.heldOn = { epoch: this.latest.epoch, paused: this.latest.paused };
    this.forget();
  }

  private forget(): void {
    this.latest = null;
    this.commands?.reset({});
    this.controls.clear();
    this.changedAt.clear();
    this.inputTiming.clear();
    this.interpolation.reset();
    this.playback.reset();
    this.presentationTick = -Infinity;
  }

  private drainInputRender(): readonly number[] {
    if (this.inputRenderMs.length === 0) return [];
    const drained = this.inputRenderMs;
    this.inputRenderMs = [];
    return drained;
  }

  private measure(
    reconciled: boolean,
    acknowledgmentMs: readonly number[] = [],
    predictionErrors: readonly number[] = [],
    arrivalIntervalMs: number | null = null
  ): void {
    const now = this.options.clock.now();
    this.options.measure({
      snapshotAgeMs: Math.max(0, now - this.receivedAt),
      presentationDelayMs:
        this.commands === null ? this.playback.delayMs(now) : null,
      arrivalIntervalMs,
      playbackSnaps: this.playback.snaps(),
      resyncs: this.resynchronized,
      inputRenderMs: this.drainInputRender(),
      pendingInputs:
        (this.commands?.outstanding() ?? 0) +
        [...this.controls.values()].reduce(
          (count, control) => count + control.prediction.pendingCount(),
          0
        ),
      reconciled,
      acknowledgmentMs,
      predictionErrors,
    });
  }
}
