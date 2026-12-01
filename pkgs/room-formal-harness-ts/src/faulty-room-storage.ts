import type { Message } from '@pkgs/message-shared-ts/message';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import type { RoomLiveCheckpoint } from '@pkgs/room-root-shared-ts/live-checkpoint';
import type { RoomIdentityErasure } from '@pkgs/room-root-shared-ts/room-service';
import type {
  CommandDedupOutcome,
  RoomStorage,
} from '@pkgs/room-root-shared-ts/server-core-storage';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

export type CommitFault = 'none' | 'before' | 'after';

export class FaultyRoomStorage implements RoomStorage {
  readonly inner = new InMemoryRoomStorage();
  private nextFault: CommitFault = 'none';

  armCommitFault(fault: CommitFault): void {
    this.nextFault = fault;
  }

  async commitCommand(
    topic: string,
    commandId: string,
    entries: LogEntry[]
  ): Promise<void> {
    const fault = this.nextFault;
    this.nextFault = 'none';
    if (fault === 'before') throw new Error('storage failed before commit');
    await this.inner.commitCommand(topic, commandId, entries);
    if (fault === 'after') throw new Error('storage reply lost after commit');
  }

  loadLiveCheckpoint(topic: string): Promise<RoomLiveCheckpoint | null> {
    return this.inner.loadLiveCheckpoint(topic);
  }

  replaceLiveCheckpoint(
    topic: string,
    expectedSeq: number,
    payload: Message | null
  ): Promise<boolean> {
    return this.inner.replaceLiveCheckpoint(topic, expectedSeq, payload);
  }

  eraseIdentity(
    topic: string,
    erasure: RoomIdentityErasure,
    invalidation: { commandId: string; entry: LogEntry }
  ): Promise<void> {
    return this.inner.eraseIdentity(topic, erasure, invalidation);
  }

  loadEventsAfter(
    topic: string,
    afterSeq: number,
    limit?: number
  ): Promise<LogEntry[]> {
    return this.inner.loadEventsAfter(topic, afterSeq, limit);
  }

  getLastSeq(topic: string): Promise<number> {
    return this.inner.getLastSeq(topic);
  }

  getDedupOutcome(
    topic: string,
    commandId: string
  ): Promise<CommandDedupOutcome | null> {
    return this.inner.getDedupOutcome(topic, commandId);
  }

  putDedupOutcome(
    topic: string,
    commandId: string,
    outcome: Extract<CommandDedupOutcome, { kind: 'rejected' }>
  ): Promise<void> {
    return this.inner.putDedupOutcome(topic, commandId, outcome);
  }
}
