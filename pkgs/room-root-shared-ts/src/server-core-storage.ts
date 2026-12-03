import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomLiveCheckpoint } from './live-checkpoint';
import type { RoomIdentityErasure } from './room-service';
import type { LogEntry, RoomError } from './types';

export type CommandDedupOutcome =
  | { kind: 'committed'; entries: LogEntry[] }
  | { kind: 'rejected'; error: RoomError };

export interface RoomStorage {
  loadLiveCheckpoint(topic: string): Promise<RoomLiveCheckpoint | null>;
  replaceLiveCheckpoint(
    topic: string,
    expectedSeq: number,
    payload: Message | null
  ): Promise<boolean>;
  eraseIdentity(
    topic: string,
    erasure: RoomIdentityErasure,
    invalidation: { commandId: string; entry: LogEntry }
  ): Promise<void>;
  loadEventsAfter(
    topic: string,
    afterSeq: number,
    limit?: number
  ): Promise<LogEntry[]>;
  getLastSeq(topic: string): Promise<number>;
  commitCommand(
    topic: string,
    commandId: string,
    entries: LogEntry[]
  ): Promise<void>;
  getDedupOutcome(
    topic: string,
    commandId: string
  ): Promise<CommandDedupOutcome | null>;
  putDedupOutcome(
    topic: string,
    commandId: string,
    outcome: Extract<CommandDedupOutcome, { kind: 'rejected' }>
  ): Promise<void>;
}
