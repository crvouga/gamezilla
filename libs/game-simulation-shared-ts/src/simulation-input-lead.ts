const SAFETY_TICKS = 2;
const SMOOTHING = 0.25;

export class SimulationInputLead {
  private ticks: number;

  constructor(
    private readonly initialTicks: number,
    private readonly maxTicks: number
  ) {
    if (!(initialTicks >= 0 && maxTicks >= initialTicks))
      throw new Error('input lead bounds must be ordered and nonnegative');
    this.ticks = initialTicks;
  }

  current(): number {
    return this.ticks;
  }

  observe(stampedTick: number, serverTick: number): void {
    const margin = stampedTick - serverTick;
    const correction = SAFETY_TICKS - margin;
    const next = this.ticks + SMOOTHING * correction;
    this.ticks = Math.max(0, Math.min(this.maxTicks, next));
  }

  reset(): void {
    this.ticks = this.initialTicks;
  }
}
