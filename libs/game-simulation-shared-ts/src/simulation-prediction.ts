import { simulationInteger } from '@pkgs/turn-game-shared-ts/simulation';

export type PredictedInput<I> = {
  readonly sequence: number;
  readonly tick: number;
  readonly value: I;
};

export type PredictionSnapshot<S> = {
  readonly epoch: string;
  readonly tick: number;
  readonly acknowledged: number;
  readonly state: S;
};

export type PredictionProjection<S, I> = (
  state: S,
  input: PredictedInput<I>,
  fromTick: number,
  inForce: I | undefined
) => S;

export class InputPrediction<S, I> {
  private authoritative: PredictionSnapshot<S>;
  private pending: PredictedInput<I>[] = [];
  private sequence: number;
  private predicted: S;
  private inForce: I | undefined = undefined;
  private origin: {
    readonly state: S;
    readonly fromTick: number;
    readonly inForce: I | undefined;
  };
  private projections = new Map<
    number,
    { readonly tick: number; readonly state: S }
  >();

  constructor(
    snapshot: PredictionSnapshot<S>,
    private readonly project: PredictionProjection<S, I>,
    private readonly capacity: number
  ) {
    if (!simulationInteger(capacity, 1))
      throw new Error('prediction capacity must be positive');
    this.assertSnapshot(snapshot);
    this.authoritative = snapshot;
    this.sequence = snapshot.acknowledged;
    this.predicted = snapshot.state;
    this.origin = {
      state: snapshot.state,
      fromTick: snapshot.tick,
      inForce: undefined,
    };
  }

  state(): S {
    return this.predicted;
  }

  pendingCount(): number {
    return this.pending.length;
  }

  projectedStateAt(
    snapshot: Pick<PredictionSnapshot<S>, 'epoch' | 'tick' | 'acknowledged'>
  ): S | null {
    if (snapshot.epoch !== this.authoritative.epoch) return null;
    const projection = this.projections.get(snapshot.acknowledged);
    return projection?.tick === snapshot.tick ? projection.state : null;
  }

  submit(value: I, tick: number): PredictedInput<I> | null {
    const latest = this.pending.at(-1);
    const supersedes = latest !== undefined && tick === latest.tick;
    const previousTick = latest?.tick ?? this.authoritative.tick;
    if (
      (!supersedes && !simulationInteger(tick, previousTick + 1)) ||
      this.pending.length >= this.capacity
    )
      return null;
    if (!Number.isSafeInteger(this.sequence + 1)) return null;
    const input = {
      sequence: this.sequence + 1,
      tick,
      value: structuredClone(value),
    };
    const origin = supersedes
      ? this.origin
      : {
          state: this.predicted,
          fromTick: previousTick,
          inForce: latest?.value ?? this.inForce,
        };
    const predicted = this.project(
      origin.state,
      input,
      origin.fromTick,
      origin.inForce
    );
    this.origin = origin;
    this.sequence = input.sequence;
    this.pending.push(input);
    this.predicted = predicted;
    this.projections.set(input.sequence, { tick, state: predicted });
    return input;
  }

  reconcile(snapshot: PredictionSnapshot<S>): boolean {
    this.assertSnapshot(snapshot);
    if (
      snapshot.epoch !== this.authoritative.epoch ||
      snapshot.tick <= this.authoritative.tick ||
      snapshot.acknowledged < this.authoritative.acknowledged ||
      snapshot.acknowledged > this.sequence
    )
      return false;
    const pending = this.pending.filter(
      (input) =>
        input.sequence > snapshot.acknowledged && input.tick > snapshot.tick
    );
    for (const input of this.pending)
      if (
        input.sequence <= snapshot.acknowledged &&
        input.tick <= snapshot.tick
      )
        this.inForce = input.value;
    let predicted = snapshot.state;
    let fromTick = snapshot.tick;
    let inForce = this.inForce;
    let origin = { state: predicted, fromTick, inForce };
    const projections = new Map<
      number,
      { readonly tick: number; readonly state: S }
    >();
    for (const [index, input] of pending.entries()) {
      if (pending[index + 1]?.tick === input.tick) continue;
      origin = { state: predicted, fromTick, inForce };
      predicted = this.project(predicted, input, fromTick, inForce);
      inForce = input.value;
      projections.set(input.sequence, { tick: input.tick, state: predicted });
      fromTick = input.tick;
    }
    this.origin = origin;
    this.authoritative = snapshot;
    this.pending = pending;
    this.predicted = predicted;
    this.projections = projections;
    return true;
  }

  reset(snapshot: PredictionSnapshot<S>): void {
    this.assertSnapshot(snapshot);
    this.authoritative = snapshot;
    this.sequence = snapshot.acknowledged;
    this.predicted = snapshot.state;
    this.pending = [];
    this.inForce = undefined;
    this.origin = {
      state: snapshot.state,
      fromTick: snapshot.tick,
      inForce: undefined,
    };
    this.projections.clear();
  }

  private assertSnapshot(snapshot: PredictionSnapshot<S>): void {
    if (
      snapshot.epoch.length === 0 ||
      !simulationInteger(snapshot.tick, 0) ||
      !simulationInteger(snapshot.acknowledged, 0)
    )
      throw new Error('invalid prediction snapshot');
  }
}
