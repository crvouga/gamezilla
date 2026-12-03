import type { Message } from '@pkgs/message-shared-ts/message';
import {
  type RoomLiveCheckpoint,
  roomLiveCheckpoint,
} from '@pkgs/room-root-shared-ts/live-checkpoint';
import type { RoomIdentityErasure } from '@pkgs/room-root-shared-ts/room-service';
import { eraseRoomIdentity } from '@pkgs/room-root-shared-ts/room-service';
import type {
  CommandDedupOutcome,
  RoomStorage,
} from '@pkgs/room-root-shared-ts/server-core-storage';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

export class MemoryRoomStorage implements RoomStorage {
  entries: LogEntry[] = [];
  dedup = new Map<string, CommandDedupOutcome>();
  private liveCheckpoint: RoomLiveCheckpoint | null = null;

  async loadLiveCheckpoint(): Promise<RoomLiveCheckpoint | null> {
    return structuredClone(this.liveCheckpoint);
  }

  async replaceLiveCheckpoint(
    _topic: string,
    expectedSeq: number,
    payload: Message | null
  ): Promise<boolean> {
    if ((this.entries.at(-1)?.seq ?? 0) !== expectedSeq) return false;
    this.liveCheckpoint =
      payload === null ? null : roomLiveCheckpoint(expectedSeq, payload);
    return true;
  }

  async eraseIdentity(
    _t: string,
    erasure: RoomIdentityErasure,
    invalidation: { commandId: string; entry: LogEntry }
  ): Promise<void> {
    this.liveCheckpoint = eraseRoomIdentity(this.liveCheckpoint, erasure);
    this.entries = eraseRoomIdentity(
      [...this.entries, invalidation.entry],
      erasure
    );
    this.dedup = new Map(
      Object.entries(eraseRoomIdentity(Object.fromEntries(this.dedup), erasure))
    );
    this.dedup.set(invalidation.commandId, {
      kind: 'committed',
      entries: [invalidation.entry],
    });
  }

  async loadEventsAfter(
    _t: string,
    afterSeq: number,
    limit?: number
  ): Promise<LogEntry[]> {
    const after = this.entries.filter((e) => e.seq > afterSeq);
    return limit === undefined ? after : after.slice(0, limit);
  }

  async getLastSeq(): Promise<number> {
    return this.entries.at(-1)?.seq ?? 0;
  }

  async commitCommand(
    _t: string,
    id: string,
    batch: LogEntry[]
  ): Promise<void> {
    const decided = this.dedup.get(id);
    if (decided?.kind === 'committed') return;
    if (decided !== undefined) throw new Error(`${id} was already refused`);
    for (const e of batch) this.entries.push(e);
    this.dedup.set(id, { kind: 'committed', entries: [...batch] });
  }

  async getDedupOutcome(
    _t: string,
    id: string
  ): Promise<CommandDedupOutcome | null> {
    return this.dedup.get(id) ?? null;
  }

  async putDedupOutcome(
    _t: string,
    id: string,
    o: Extract<CommandDedupOutcome, { kind: 'rejected' }>
  ): Promise<void> {
    if (!this.dedup.has(id)) this.dedup.set(id, o);
  }
}
