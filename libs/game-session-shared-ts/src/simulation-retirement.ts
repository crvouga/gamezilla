import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationStep } from '@pkgs/turn-game-shared-ts/simulation';

export class SimulationRetirement {
  private readonly from = new Map<GameSide, number>();
  private ordered: readonly [GameSide, number][] = [];
  private readonly graceTicks: number;
  private readonly retire: (state: unknown, side: GameSide) => unknown;

  constructor(simulation: RegisteredSimulation) {
    const disconnection = simulation.disconnection;
    if (disconnection?.policy !== 'continue')
      throw new Error('only a continuing simulation retires absent seats');
    this.retire = disconnection.retire;
    this.graceTicks = Math.ceil(
      (disconnection.graceMs * simulation.timing.tickRate) / 1000
    );
  }

  absent(sides: readonly GameSide[], committedTick: number): void {
    for (const side of [...this.from.keys()])
      if (!sides.includes(side)) this.from.delete(side);
    for (const side of sides)
      if (!this.from.has(side))
        this.from.set(side, committedTick + 1 + this.graceTicks);
    this.ordered = [...this.from].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    );
  }

  private retired(state: unknown, tick: number) {
    for (const [side, from] of this.ordered)
      if (tick >= from) state = this.retire(state, side);
    return state;
  }

  wrap(
    step: SimulationStep<unknown, unknown>
  ): SimulationStep<unknown, unknown> {
    return (state, inputs, context) => {
      if (this.ordered.length === 0) return step(state, inputs, context);
      const before = this.retired(state, context.tick);
      return this.retired(step(before, inputs, context), context.tick);
    };
  }
}

export function continuesWhenAbsent(simulation: RegisteredSimulation): boolean {
  return simulation.disconnection?.policy === 'continue';
}
