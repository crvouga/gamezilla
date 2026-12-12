import type { SimulationSnapshotPayload } from '@libs/game-simulation-shared-ts/simulation-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import type { SimulationSessionView } from './simulation-session-view';

export type SimulationFrame = {
  readonly phase: SimulationExecution['phase'];
  readonly view: SimulationSessionView;
  readonly execution: SimulationExecution;
  readonly message: Message<SimulationSnapshotPayload>;
  readonly audience: readonly string[] | undefined;
};

function mergeAudience(
  queued: readonly string[] | undefined,
  next: readonly string[] | undefined
): readonly string[] | undefined {
  if (queued === undefined || next === undefined) return undefined;
  return [...new Set([...queued, ...next])];
}

export class LatestFramePersistence {
  private inFlight = 0;
  private targeted = false;
  private queued: SimulationFrame | null = null;
  private published = -1;

  constructor(
    private readonly persist: (frame: SimulationFrame) => Promise<void>,
    private readonly capacity: 1 | 2
  ) {}

  offer(frame: SimulationFrame): void {
    this.queued =
      this.queued === null
        ? frame
        : {
            ...frame,
            audience: mergeAudience(this.queued.audience, frame.audience),
          };
    void this.pump();
  }

  superseded(frame: SimulationFrame): boolean {
    return frame.message.payload.revision <= this.published;
  }

  accept(frame: SimulationFrame): boolean {
    if (this.superseded(frame)) return false;
    this.published = frame.message.payload.revision;
    return true;
  }

  clear(): void {
    this.queued = null;
    this.published = -1;
  }

  private async pump(): Promise<void> {
    for (let count = 0; count < Number.MAX_SAFE_INTEGER; count++) {
      const frame = this.queued;
      if (frame === null || this.inFlight >= this.capacity || this.targeted)
        return;
      if (frame.audience !== undefined && this.inFlight !== 0) return;
      this.queued = null;
      this.inFlight++;
      this.targeted = frame.audience !== undefined;
      try {
        await this.persist(frame);
      } finally {
        this.inFlight--;
        this.targeted = false;
      }
    }
    throw new RangeError('simulation frame revision exhausted');
  }
}
