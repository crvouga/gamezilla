import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import { drawThinkingMs } from './thinking-time';

export class MovePacing {
  private position: string | null = null;
  private moveAt = 0;
  private planned = 0;
  constructor(
    private readonly bounds: { readonly minMs: number; readonly maxMs: number },
    private readonly random: Random,
    private previousMs: number | null
  ) {}
  ready(position: string, nowMs: number): boolean {
    if (this.position !== position) {
      this.position = position;
      this.planned = drawThinkingMs(this.bounds, this.previousMs, this.random);
      this.moveAt = nowMs + this.planned;
    }
    return nowMs >= this.moveAt;
  }
  moved(): void {
    this.previousMs = this.planned;
  }
  idle(): void {
    this.position = null;
  }
  wakeAt(): number | null {
    return this.position === null ? null : this.moveAt;
  }
}
