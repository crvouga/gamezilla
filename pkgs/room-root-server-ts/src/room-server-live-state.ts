import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';

type LiveStateWrite = {
  readonly atSeq: number;
  readonly payload: RoomCommandPayload;
  readonly resolve: (saved: boolean) => void;
  readonly reject: (error: unknown) => void;
};

const MAX_LIVE_STATE_WRITES_PER_DRAIN = 2 ** 16;

export class LiveStateWriter {
  private readonly queue: LiveStateWrite[] = [];
  private writing = false;

  constructor(
    private readonly args: {
      readonly storage: RoomStorage;
      readonly topic: string;
      readonly tip: () => number;
      readonly acceptsLiveState: (payload: RoomCommandPayload) => boolean;
    }
  ) {}

  write(payload: RoomCommandPayload, revision?: number): Promise<boolean> {
    if (revision !== undefined) {
      const atSeq = this.args.tip();
      if (!this.args.acceptsLiveState(payload)) return Promise.resolve(false);
      return this.args.storage.replaceLiveState(this.args.topic, atSeq, payload, revision);
    }
    return new Promise<boolean>((resolve, reject) => {
      const atSeq = this.args.tip();
      if (!this.args.acceptsLiveState(payload)) {
        resolve(false);
        return;
      }
      this.queue.push({ atSeq, payload, resolve, reject });
      if (!this.writing) void this.drain();
    });
  }

  private async drain(): Promise<void> {
    this.writing = true;
    for (let step = 0; step < MAX_LIVE_STATE_WRITES_PER_DRAIN; step++) {
      const next = this.queue.shift();
      if (next === undefined) break;
      await this.store(next);
    }
    this.writing = false;
  }

  private async store(write: LiveStateWrite): Promise<void> {
    if (this.args.tip() !== write.atSeq) {
      write.resolve(false);
      return;
    }
    try {
      write.resolve(
        await this.args.storage.replaceLiveState(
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
