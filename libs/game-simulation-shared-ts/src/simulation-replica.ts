import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type RegisteredSimulation,
  simulationInputPolicy,
} from '@pkgs/turn-game-shared-ts/game-simulation';
import type { RollbackTimeline } from './rollback-timeline';
import { SimulationAuthorityClock } from './simulation-authority-clock';
import { SimulationCommandOutbox } from './simulation-command-outbox';
import { SimulationInputLead } from './simulation-input-lead';
import { SimulationInputTiming } from './simulation-input-timing';
import {
  SimulationInputRelayed,
  type SimulationRelayedInputPayload,
  type SimulationSnapshotPayload,
  SubmitSimulationInput,
} from './simulation-messages';
import {
  replicaTimeline,
  type SimulationOrigin,
  UNKNOWN_SIMULATION_ORIGIN,
} from './simulation-replica-origin';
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

type ReplicaOptions = {
  readonly simulation: RegisteredSimulation;
  readonly clock: Clock;
  readonly send: (message: Message) => string | null;
  readonly measure: (sample: SimulationReplicaSample) => void;
  readonly origin?: () => SimulationOrigin;
};

type Rendered = { readonly epoch: string; readonly tick: number };

const INITIAL_LEAD_TICKS = 3;

export class SimulationReplica {
  private latest: SimulationSnapshotPayload | null = null;
  private latestState: unknown = null;
  private timeline: RollbackTimeline<unknown, unknown> | null = null;
  private rendered: Rendered | null = null;
  private receivedAt = 0;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private lastChangeSentAt = Number.NEGATIVE_INFINITY;
  private measuredAt = Number.NEGATIVE_INFINITY;
  private resynchronized = 0;
  private corrections = 0;
  private readonly changedAt = new Map<GameSide, number>();
  private inputRenderMs: number[] = [];
  private readonly playback: SimulationAuthorityClock;
  private readonly inputTiming;
  private readonly lead: SimulationInputLead;
  private readonly stamped = new Map<string, number>();
  private readonly sequences = new Map<GameSide, number>();
  private readonly lastTicks = new Map<GameSide, number>();
  private readonly held = new Map<GameSide, unknown>();
  private readonly changed = new Set<GameSide>();
  private heldOn: { readonly epoch: string; readonly paused: boolean } | null =
    null;
  private readonly commands: SimulationCommandOutbox | null;

  constructor(private readonly options: ReplicaOptions) {
    const timing = options.simulation.timing;
    this.playback = new SimulationAuthorityClock(timing.tickRate);
    this.inputTiming = new SimulationInputTiming(
      Math.min(64, timing.maxQueuedInputs)
    );
    this.lead = new SimulationInputLead(
      Math.min(INITIAL_LEAD_TICKS, timing.maxInputLeadTicks),
      Math.max(
        0,
        Math.min(
          timing.maxInputLeadTicks - 2,
          Math.ceil(timing.tickRate / 2) - 1
        )
      )
    );
    const policy = simulationInputPolicy(options.simulation);
    this.commands =
      policy.mode === 'commands'
        ? new SimulationCommandOutbox(
            Math.min(64, 2 * policy.maxPendingPerPlayer)
          )
        : null;
  }

  receive(message: Message, expectedEpoch: string): boolean {
    if (SimulationInputRelayed.is(message))
      return this.relayed(message.payload, expectedEpoch);
    const snapshot = acceptedSnapshot(message, expectedEpoch, this.latest);
    if (snapshot === null) return false;
    const state = this.options.simulation.codec.decode(snapshot.state);
    if (state === null) return false;
    const previous = this.latest;
    if (startsNewPlayback(previous, snapshot))
      this.resetForNewPlayback(previous, snapshot);
    const arrivalMs = this.receivedAt;
    this.latest = snapshot;
    this.latestState = state;
    this.heldOn = null;
    this.commands?.acknowledge(
      snapshot.acknowledged,
      this.options.simulation.rounds?.current(state)
    );
    this.receivedAt = this.options.clock.now();
    if (!snapshot.paused) this.playback.arrive(snapshot.tick, this.receivedAt);
    const predictionErrors = this.reconcile(snapshot, state);
    this.measure(
      previous !== null,
      this.acknowledge(snapshot),
      predictionErrors,
      this.arrivalIntervalMs(previous, snapshot, arrivalMs)
    );
    return true;
  }

  private relayed(
    payload: SimulationRelayedInputPayload,
    expectedEpoch: string
  ): boolean {
    const timeline = this.timeline;
    if (
      timeline === null ||
      payload.epoch !== expectedEpoch ||
      payload.epoch !== this.latest?.epoch
    )
      return false;
    const value = this.options.simulation.parseInput(payload.value);
    if (value === null) return false;
    const key = `${payload.playerId}:${payload.sequence}`;
    const stampedTick = this.stamped.get(key);
    if (stampedTick !== undefined) {
      this.stamped.delete(key);
      this.lead.observe(stampedTick, payload.at);
    }
    const result = timeline.insert({
      playerId: payload.playerId,
      sequence: payload.sequence,
      tick: payload.tick,
      value,
    });
    return (
      result === 'inserted' || result === 'moved' || result === 'unchanged'
    );
  }

  private resetForNewPlayback(
    previous: SimulationSnapshotPayload | null,
    snapshot: SimulationSnapshotPayload
  ): void {
    this.inputTiming.clear();
    this.stamped.clear();
    this.timeline = null;
    const heldOn = previous ?? this.heldOn;
    if (heldOn?.epoch !== snapshot.epoch || heldOn.paused !== snapshot.paused)
      this.held.clear();
    if (this.rendered?.epoch !== snapshot.epoch) {
      this.rendered = null;
      this.lastTicks.clear();
      this.sequences.clear();
    }
    this.commands?.reset(snapshot.acknowledged);
    this.playback.reset();
  }

  private reconcile(
    snapshot: SimulationSnapshotPayload,
    state: unknown
  ): readonly number[] {
    const base = {
      tick: snapshot.tick,
      state,
      acknowledged: snapshot.acknowledged,
    };
    if (snapshot.paused) {
      this.timeline = null;
      return [];
    }
    const timeline = this.timeline;
    if (timeline === null) {
      this.timeline = replicaTimeline(
        this.options.simulation,
        this.origin(),
        base
      );
      return [];
    }
    if (snapshot.tick <= timeline.confirmedTick()) return [];
    const confirmed = timeline.confirm(snapshot.tick);
    const predicted = confirmed ? timeline.confirmed() : null;
    const agreed =
      predicted !== null &&
      this.options.simulation.codec.encode(predicted) === snapshot.state;
    if (agreed) return this.predictionErrors(predicted, state, 0);
    this.corrections++;
    timeline.rebase(base);
    return predicted === null
      ? []
      : this.predictionErrors(predicted, state, null);
  }

  private predictionErrors(
    predicted: unknown,
    authoritative: unknown,
    agreed: 0 | null
  ): readonly number[] {
    const measure = this.options.simulation.presentation?.predictionError;
    if (measure === undefined) return [];
    const errors: number[] = [];
    for (const side of this.held.keys()) {
      const error = agreed ?? measure(predicted, authoritative, side);
      if (error !== null && Number.isFinite(error) && error >= 0 && error <= 1)
        errors.push(error);
    }
    return errors;
  }

  private acknowledge(snapshot: SimulationSnapshotPayload): readonly number[] {
    const samples: number[] = [];
    const sides = new Set<GameSide>([
      ...this.sequences.keys(),
      ...(this.commands?.sides() ?? []),
    ]);
    for (const side of sides)
      samples.push(
        ...this.inputTiming.acknowledge(
          side,
          snapshot.acknowledged[side] ?? 0,
          this.receivedAt
        )
      );
    return samples;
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
    const snapshot = this.latest;
    const commands = this.commands;
    if (snapshot === null || commands === null || this.isStale()) return false;
    const sequence = commands.next(side, snapshot.acknowledged[side]);
    if (sequence === null) return false;
    const tick = this.inputTick(snapshot, this.options.clock.now());
    if (!this.changedAt.has(side))
      this.changedAt.set(side, this.options.clock.now());
    return this.submit(side, { sequence, tick, value });
  }

  pump(): void {
    const snapshot = this.latest;
    const now = this.options.clock.now();
    const refreshMs =
      1000 / Math.min(30, this.options.simulation.timing.tickRate);
    const immediate =
      this.changed.size > 0 && now - this.lastChangeSentAt >= refreshMs;
    if (snapshot === null || !this.mayPump(snapshot, now, immediate, refreshMs))
      return;
    this.lastSentAt = now;
    if (this.changed.size > 0) this.lastChangeSentAt = now;
    const tick = this.inputTick(snapshot, now);
    if (tick - snapshot.tick > this.options.simulation.timing.maxInputLeadTicks)
      return;
    for (const [side, value] of this.held)
      this.hold(side, value, Math.max(tick, this.lastTicks.get(side) ?? 0));
    this.changed.clear();
  }

  private hold(side: GameSide, value: unknown, tick: number): void {
    const snapshot = this.latest;
    if (snapshot === null) return;
    if (tick === this.lastTicks.get(side) && !this.changed.has(side)) return;
    const sequence =
      Math.max(
        this.sequences.get(side) ?? 0,
        snapshot.acknowledged[side] ?? 0
      ) + 1;
    this.submit(side, { sequence, tick, value });
  }

  private submit(
    side: GameSide,
    input: {
      readonly sequence: number;
      readonly tick: number;
      readonly value: unknown;
    }
  ): boolean {
    const snapshot = this.latest;
    if (snapshot === null) return false;
    const now = this.options.clock.now();
    this.sequences.set(side, input.sequence);
    this.lastTicks.set(side, input.tick);
    this.timeline?.insert({ playerId: side, ...input });
    if (this.stamped.size < 256)
      this.stamped.set(`${side}:${input.sequence}`, input.tick);
    this.inputTiming.record(side, input.sequence, now);
    const sent = this.options.send(
      SubmitSimulationInput({
        version: 1,
        epoch: snapshot.epoch,
        playerId: side,
        ...input,
      })
    );
    if (sent === null) {
      this.reset();
      return false;
    }
    return true;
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

  private authorityTick(
    snapshot: SimulationSnapshotPayload,
    now: number
  ): number {
    if (this.playback.started())
      return Math.max(snapshot.tick, this.playback.tick(now));
    const age = Math.max(0, now - this.receivedAt);
    return (
      snapshot.tick + (age * this.options.simulation.timing.tickRate) / 1000
    );
  }

  private presentTarget(
    snapshot: SimulationSnapshotPayload,
    now: number
  ): number {
    return this.authorityTick(snapshot, now) + this.lead.current();
  }

  private inputTick(snapshot: SimulationSnapshotPayload, now: number): number {
    const rendered = this.timeline?.presentTick() ?? snapshot.tick;
    return (
      Math.max(rendered, Math.floor(this.presentTarget(snapshot, now))) + 1
    );
  }

  sample(): unknown | null {
    const snapshot = this.latest;
    if (snapshot === null) return null;
    const now = this.options.clock.now();
    this.measureIfDue(now);
    const timeline = this.timeline;
    if (timeline === null || snapshot.paused) return this.latestState;
    const target = Math.max(
      this.presentTarget(snapshot, now),
      this.rendered?.tick ?? Number.NEGATIVE_INFINITY
    );
    const tick = timeline.advanceTo(Math.ceil(target));
    const fraction = Math.max(0, Math.min(1, 1 - (tick - target)));
    const interpolate = this.options.simulation.presentation?.interpolate;
    const state =
      interpolate === undefined || fraction >= 1
        ? timeline.present()
        : interpolate(timeline.previous(), timeline.present(), fraction);
    if (
      this.options.simulation.presentation?.canPresentPrediction?.(
        timeline.confirmed(),
        state
      ) === false
    )
      return this.rendered === null ? timeline.confirmed() : null;
    this.rendered = { epoch: snapshot.epoch, tick: tick - 1 + fraction };
    this.recordInputRender(now);
    return state;
  }

  private measureIfDue(now: number): void {
    if (now - this.measuredAt < 1000) return;
    this.measuredAt = now;
    this.measure(false);
  }

  private recordInputRender(now: number): void {
    for (const [side, changed] of this.changedAt) {
      if (this.inputRenderMs.length < 256)
        this.inputRenderMs.push(now - changed);
      this.changedAt.delete(side);
    }
  }

  confirmedPosition(): string | null {
    const snapshot = this.latest;
    if (snapshot === null) return null;
    const timeline = this.timeline;
    return timeline === null
      ? snapshot.state
      : this.options.simulation.codec.encode(timeline.confirmed());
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
    this.latestState = null;
    this.timeline = null;
    this.commands?.reset({});
    this.changedAt.clear();
    this.stamped.clear();
    this.inputTiming.clear();
    this.playback.reset();
    this.lead.reset();
  }

  private origin(): SimulationOrigin {
    return this.options.origin?.() ?? UNKNOWN_SIMULATION_ORIGIN;
  }

  private drainInputRender(): readonly number[] {
    if (this.inputRenderMs.length === 0) return [];
    const drained = this.inputRenderMs;
    this.inputRenderMs = [];
    return drained;
  }

  private presentationDelayMs(now: number): number | null {
    const snapshot = this.latest;
    if (snapshot === null || this.rendered === null) return null;
    const ticks = this.authorityTick(snapshot, now) - this.rendered.tick;
    return Math.max(
      0,
      (ticks * 1000) / this.options.simulation.timing.tickRate
    );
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
      presentationDelayMs: this.presentationDelayMs(now),
      arrivalIntervalMs,
      playbackSnaps: this.corrections,
      resyncs: this.resynchronized,
      inputRenderMs: this.drainInputRender(),
      pendingInputs:
        (this.commands?.outstanding() ?? 0) +
        (this.timeline?.pendingCount() ?? 0),
      reconciled,
      acknowledgmentMs,
      predictionErrors,
    });
  }
}
