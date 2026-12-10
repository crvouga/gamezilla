const WINDOW = 32;
const STALE_MS = 1000;

export class SimulationAuthorityClock {
  private readonly offsets = new Float64Array(WINDOW);
  private readonly intervalMs: number;
  private count = 0;
  private next = 0;
  private baseMs = 0;
  private arrivedAt = Number.NaN;

  constructor(tickRate: number) {
    if (!(tickRate > 0)) throw new Error('authority clock needs a tick rate');
    this.intervalMs = 1000 / tickRate;
  }

  arrive(tick: number, atMs: number): void {
    if (atMs - this.arrivedAt > STALE_MS) this.restart();
    this.arrivedAt = atMs;
    this.offsets[this.next] = atMs - tick * this.intervalMs;
    this.next = (this.next + 1) % WINDOW;
    this.count = Math.min(WINDOW, this.count + 1);
    let earliest = Number.POSITIVE_INFINITY;
    for (let index = 0; index < this.count; index++)
      earliest = Math.min(earliest, this.offsets[index] ?? earliest);
    this.baseMs = earliest;
  }

  started(): boolean {
    return this.count > 0;
  }

  tick(nowMs: number): number {
    return (nowMs - this.baseMs) / this.intervalMs;
  }

  reset(): void {
    this.restart();
    this.arrivedAt = Number.NaN;
  }

  private restart(): void {
    this.count = 0;
    this.next = 0;
  }
}
