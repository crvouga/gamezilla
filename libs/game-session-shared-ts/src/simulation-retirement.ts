import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationStep } from '@pkgs/turn-game-shared-ts/simulation';

export class SimulationRetirement {
  private readonly from = new Map<GameSide, number>();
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
  }

  wrap(
    step: SimulationStep<unknown, unknown>
  ): SimulationStep<unknown, unknown> {
    return (state, inputs, context) => {
      const due = [...this.from]
        .filter(([, from]) => context.tick >= from)
        .map(([side]) => side)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const retired = (current: unknown) =>
        due.reduce((next, side) => this.retire(next, side), current);
      return retired(step(retired(state), inputs, context));
    };
  }
}

export function continuesWhenAbsent(simulation: RegisteredSimulation): boolean {
  return simulation.disconnection?.policy === 'continue';
}
