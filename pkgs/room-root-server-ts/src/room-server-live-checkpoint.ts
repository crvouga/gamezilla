import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';

type CheckpointWrite = {
  readonly atSeq: number;
  readonly payload: RoomCommandPayload;
  readonly resolve: (saved: boolean) => void;
  readonly reject: (error: unknown) => void;
};

const MAX_CHECKPOINT_WRITES_PER_DRAIN = 2 ** 16;

export class LiveCheckpointWriter {
  private readonly queue: CheckpointWrite[] = [];
  private writing = false;

  constructor(
    private readonly args: {
      readonly storage: RoomStorage;
      readonly topic: string;
      readonly tip: () => number;
      readonly acceptsCheckpoint: (payload: RoomCommandPayload) => boolean;
    }
  ) {}

  write(payload: RoomCommandPayload): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      const atSeq = this.args.tip();
      if (!this.args.acceptsCheckpoint(payload)) {
        resolve(false);
        return;
      }
      this.queue.push({ atSeq, payload, resolve, reject });
      if (!this.writing) void this.drain();
    });
  }

  private async drain(): Promise<void> {
    this.writing = true;
    for (let step = 0; step < MAX_CHECKPOINT_WRITES_PER_DRAIN; step++) {
      const next = this.queue.shift();
      if (next === undefined) break;
      await this.store(next);
    }
    this.writing = false;
  }

  private async store(write: CheckpointWrite): Promise<void> {
    if (this.args.tip() !== write.atSeq) {
      write.resolve(false);
      return;
    }
    try {
      write.resolve(
        await this.args.storage.replaceLiveCheckpoint(
          this.args.topic,
          write.atSeq,
          write.payload
        )
      );
    } catch (error) {
      write.reject(error);
    }
  }
}
