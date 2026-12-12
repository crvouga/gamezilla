import type {
  SimulationInput,
  SimulationInputResult,
  SimulationOptions,
} from '@pkgs/turn-game-shared-ts/simulation';
import { simulationInteger } from '@pkgs/turn-game-shared-ts/simulation';

function compareInputs<I>(
  a: SimulationInput<I>,
  b: SimulationInput<I>
): number {
  if (a.playerId !== b.playerId) return a.playerId < b.playerId ? -1 : 1;
  return a.sequence - b.sequence;
}

const EMPTY_INPUTS: readonly never[] = Object.freeze([]);

export class SimulationInputs<I> {
  private pending: SimulationInput<I>[] = [];
  private ackView: Readonly<Record<string, number>> | undefined;
  private readonly acknowledged = new Map<string, number>();

  constructor(private readonly options: SimulationOptions) {}

  add(input: SimulationInput<I>, committedTick: number): SimulationInputResult {
    if (
      input.playerId.length === 0 ||
      !simulationInteger(input.sequence, 1) ||
      !simulationInteger(input.tick, 1)
    )
      return { accepted: false, reason: 'invalid' };
    if (input.tick <= committedTick) return { accepted: false, reason: 'late' };
    if (input.tick - committedTick > this.options.maxInputLeadTicks)
      return { accepted: false, reason: 'future' };
    if (
      input.sequence <= (this.acknowledged.get(input.playerId) ?? 0) ||
      this.pending.some(
        (item) =>
          item.playerId === input.playerId && item.sequence === input.sequence
      )
    )
      return { accepted: false, reason: 'duplicate' };
    if (this.pending.length >= this.options.maxQueuedInputs)
      return { accepted: false, reason: 'full' };
    this.pending.push(structuredClone(input));
    return { accepted: true };
  }

  at(tick: number): readonly SimulationInput<I>[] {
    let due: SimulationInput<I>[] | undefined;
    for (const input of this.pending) {
      if (
        input.tick === tick &&
        input.sequence > (this.acknowledged.get(input.playerId) ?? 0)
      )
        (due ??= []).push(input);
    }
    if (!due) return EMPTY_INPUTS;
    return due.length === 1 ? due : due.sort(compareInputs);
  }

  commit(tick: number, inputs: readonly SimulationInput<I>[]): void {
    if (!this.pending.length) return;
    let kept = 0;
    for (const input of this.pending) {
      if (input.tick > tick) this.pending[kept++] = input;
    }
    this.pending.length = kept;
    if (inputs.length) this.ackView = undefined;
    for (const input of inputs)
      this.acknowledged.set(input.playerId, input.sequence);
  }

  seen(playerId: string, sequence: number): boolean {
    return (
      sequence <= (this.acknowledged.get(playerId) ?? 0) ||
      this.pending.some(
        (item) => item.playerId === playerId && item.sequence === sequence
      )
    );
  }

  pendingFor(playerId: string): number {
    let count = 0;
    for (const item of this.pending) if (item.playerId === playerId) count++;
    return count;
  }

  discard(playerId: string): void {
    this.ackView = undefined;
    for (const item of this.pending)
      if (
        item.playerId === playerId &&
        item.sequence > (this.acknowledged.get(playerId) ?? 0)
      )
        this.acknowledged.set(playerId, item.sequence);
    this.pending = this.pending.filter((item) => item.playerId !== playerId);
  }

  acknowledgments(): Readonly<Record<string, number>> {
    return (this.ackView ??= Object.freeze(
      Object.fromEntries(
        [...this.acknowledged].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      )
    ));
  }

  reset(acknowledged: Readonly<Record<string, number>>): void {
    const entries = Object.entries(acknowledged);
    for (const [player, sequence] of entries)
      if (player.length === 0 || !simulationInteger(sequence, 0))
        throw new Error('invalid simulation acknowledgment');
    this.pending = [];
    this.ackView = undefined;
    this.acknowledged.clear();
    for (const [player, sequence] of entries) {
      this.acknowledged.set(player, sequence);
    }
  }
}
