import type {
  SimulationInput,
  SimulationStep,
} from '@pkgs/turn-game-shared-ts/simulation';
import { simulationInteger } from '@pkgs/turn-game-shared-ts/simulation';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';

export type RollbackOptions = {
  readonly tickRate: number;
  readonly seed: string;
  readonly maxRollbackTicks: number;
  readonly maxPendingInputs: number;
};

export type RollbackBase<S> = {
  readonly tick: number;
  readonly state: S;
  readonly acknowledged?: Readonly<Record<string, number>>;
};

export type RollbackInsert =
  | 'inserted'
  | 'moved'
  | 'unchanged'
  | 'confirmed'
  | 'beyond-window'
  | 'full'
  | 'invalid';

function compareInputs<I>(
  a: SimulationInput<I>,
  b: SimulationInput<I>
): number {
  if (a.playerId !== b.playerId) return a.playerId < b.playerId ? -1 : 1;
  return a.sequence - b.sequence;
}

function inputKey(playerId: string, sequence: number): string {
  return `${playerId}\u0000${sequence}`;
}

function validInput<I>(input: SimulationInput<I>): boolean {
  return (
    input.playerId.length > 0 &&
    simulationInteger(input.sequence, 1) &&
    simulationInteger(input.tick, 1)
  );
}

export class RollbackTimeline<S, I> {
  private readonly random;
  private readonly deltaMs: number;
  private base: RollbackBase<S>;
  private states: S[] = [];
  private readonly byTick = new Map<number, SimulationInput<I>[]>();
  private readonly placed = new Map<string, number>();
  private readonly acknowledged = new Map<string, number>();
  private dirtyFrom = Number.POSITIVE_INFINITY;

  constructor(
    base: RollbackBase<S>,
    private readonly step: SimulationStep<S, I>,
    readonly options: RollbackOptions
  ) {
    if (
      !simulationInteger(options.tickRate, 1) ||
      !simulationInteger(options.maxRollbackTicks, 1) ||
      !simulationInteger(options.maxPendingInputs, 1)
    )
      throw new Error('rollback options must be positive integers');
    this.random = createSeededRng(options.seed);
    this.deltaMs = 1000 / options.tickRate;
    this.base = base;
    this.reset(base);
  }

  confirmedTick(): number {
    return this.base.tick;
  }

  presentTick(): number {
    return this.base.tick + this.states.length - 1;
  }

  confirmed(): S {
    return this.base.state;
  }

  present(): S {
    this.resolve();
    return this.stateAt(this.presentTick());
  }

  previous(): S {
    this.resolve();
    return this.stateAt(Math.max(this.base.tick, this.presentTick() - 1));
  }

  acknowledgments(): Readonly<Record<string, number>> {
    return Object.fromEntries(
      [...this.acknowledged].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    );
  }

  pendingCount(): number {
    return this.placed.size;
  }

  reset(base: RollbackBase<S>): void {
    if (!simulationInteger(base.tick, 0))
      throw new Error('rollback base tick must be a nonnegative integer');
    this.base = base;
    this.states = [base.state];
    this.byTick.clear();
    this.placed.clear();
    this.acknowledged.clear();
    for (const [player, sequence] of Object.entries(base.acknowledged ?? {}))
      this.acknowledged.set(player, sequence);
    this.dirtyFrom = Number.POSITIVE_INFINITY;
  }

  rebase(base: RollbackBase<S>): void {
    const kept: SimulationInput<I>[] = [];
    for (const inputs of this.byTick.values()) kept.push(...inputs);
    this.reset(base);
    for (const input of kept) this.insert(input);
  }

  pending(): readonly SimulationInput<I>[] {
    const inputs: SimulationInput<I>[] = [];
    for (const list of this.byTick.values()) inputs.push(...list);
    return inputs;
  }

  insert(input: SimulationInput<I>): RollbackInsert {
    const refusal = this.refusal(input);
    if (refusal !== null) return refusal;
    const key = inputKey(input.playerId, input.sequence);
    const at = this.placed.get(key);
    if (at === input.tick) return 'unchanged';
    if (at === undefined && this.placed.size >= this.options.maxPendingInputs)
      return 'full';
    if (at !== undefined) this.remove(key, at);
    this.place(key, input);
    return at === undefined ? 'inserted' : 'moved';
  }

  private refusal(input: SimulationInput<I>): RollbackInsert | null {
    if (!validInput(input)) return 'invalid';
    const settled = this.acknowledged.get(input.playerId) ?? 0;
    if (input.sequence <= settled || input.tick <= this.base.tick)
      return 'confirmed';
    if (input.tick > this.base.tick + this.options.maxRollbackTicks)
      return 'beyond-window';
    return null;
  }

  advanceTo(tick: number): number {
    this.resolve();
    const limit = Math.min(
      tick,
      this.base.tick + this.options.maxRollbackTicks
    );
    const from = this.presentTick();
    for (let next = from + 1; next <= limit; next++)
      this.states.push(this.simulate(next, this.stateAt(next - 1)));
    return this.presentTick();
  }

  confirm(tick: number): boolean {
    if (!simulationInteger(tick, 0) || tick <= this.base.tick) return false;
    if (tick > this.base.tick + this.options.maxRollbackTicks) return false;
    if (tick > this.presentTick()) this.advanceTo(tick);
    this.resolve();
    const state = this.stateAt(tick);
    for (let settled = this.base.tick + 1; settled <= tick; settled++)
      this.settle(settled);
    this.states = this.states.slice(tick - this.base.tick);
    this.base = { tick, state };
    return true;
  }

  private settle(tick: number): void {
    const inputs = this.byTick.get(tick);
    if (inputs === undefined) return;
    for (const input of inputs) {
      this.placed.delete(inputKey(input.playerId, input.sequence));
      const previous = this.acknowledged.get(input.playerId) ?? 0;
      if (input.sequence > previous)
        this.acknowledged.set(input.playerId, input.sequence);
    }
    this.byTick.delete(tick);
  }

  private place(key: string, input: SimulationInput<I>): void {
    const list = this.byTick.get(input.tick) ?? [];
    list.push(input);
    list.sort(compareInputs);
    this.byTick.set(input.tick, list);
    this.placed.set(key, input.tick);
    this.dirtyFrom = Math.min(this.dirtyFrom, input.tick);
  }

  private remove(key: string, tick: number): void {
    const list = this.byTick.get(tick) ?? [];
    const kept = list.filter(
      (item) => inputKey(item.playerId, item.sequence) !== key
    );
    if (kept.length === 0) this.byTick.delete(tick);
    else this.byTick.set(tick, kept);
    this.placed.delete(key);
    this.dirtyFrom = Math.min(this.dirtyFrom, tick);
  }

  private resolve(): void {
    const present = this.presentTick();
    if (this.dirtyFrom > present) {
      this.dirtyFrom = Number.POSITIVE_INFINITY;
      return;
    }
    for (let tick = this.dirtyFrom; tick <= present; tick++)
      this.states[tick - this.base.tick] = this.simulate(
        tick,
        this.stateAt(tick - 1)
      );
    this.dirtyFrom = Number.POSITIVE_INFINITY;
  }

  private stateAt(tick: number): S {
    const state = this.states[tick - this.base.tick];
    if (state === undefined)
      throw new Error(`rollback state for tick ${tick} is not held`);
    return state;
  }

  private simulate(tick: number, from: S): S {
    return this.step(from, this.byTick.get(tick) ?? [], {
      tick,
      deltaMs: this.deltaMs,
      elapsedMs: tick * this.deltaMs,
      random: this.random.fork(String(tick)).random,
    });
  }
}
