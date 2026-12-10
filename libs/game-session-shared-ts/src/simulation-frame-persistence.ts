import type { Message } from '@pkgs/message-shared-ts/message';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import type { SimulationSessionView } from './simulation-session-view';

export type SimulationFrame = {
  readonly view: SimulationSessionView;
  readonly execution: SimulationExecution;
  readonly message: Message;
  readonly audience: readonly string[] | undefined;
};

const MAX_FRAMES_PER_PUMP = 2 ** 16;

function mergeAudience(
  queued: readonly string[] | undefined,
  next: readonly string[] | undefined
): readonly string[] | undefined {
  if (queued === undefined || next === undefined) return undefined;
  return [...new Set([...queued, ...next])];
}

export class LatestFramePersistence {
  private persisting = false;
  private queued: SimulationFrame | null = null;

  constructor(
    private readonly persist: (frame: SimulationFrame) => Promise<void>
  ) {}

  offer(frame: SimulationFrame): void {
    this.queued =
      this.queued === null
        ? frame
        : {
            ...frame,
            audience: mergeAudience(this.queued.audience, frame.audience),
          };
    if (!this.persisting) void this.pump();
  }

  clear(): void {
    this.queued = null;
  }

  private async pump(): Promise<void> {
    this.persisting = true;
    for (let step = 0; step < MAX_FRAMES_PER_PUMP; step++) {
      const frame = this.queued;
      if (frame === null) break;
      this.queued = null;
      await this.persist(frame);
    }
    this.persisting = false;
  }
}
