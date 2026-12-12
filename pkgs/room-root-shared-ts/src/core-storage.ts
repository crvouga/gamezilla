import type { Message } from '@pkgs/message-shared-ts/message';
import type { RoomLiveState } from './live-state';
import type { LogEntry, RoomCommandPayload } from './types';

export type QueuedCommand = {
  id: string;
  ts: number;
  payload: RoomCommandPayload;
};

export interface ClientRoomStorage {
  loadCommitted(): Promise<{ lastSeq: number; entries: LogEntry[] }>;
  appendCommitted(entries: readonly LogEntry[]): Promise<void>;
  resetCommitted(): Promise<void>;
  loadQueued(): Promise<QueuedCommand[]>;
  saveQueued(queue: readonly QueuedCommand[]): Promise<void>;
  loadLiveState(): Promise<RoomLiveState | null>;
  replaceLiveState(
    expectedSeq: number,
    payload: Message | null
  ): Promise<boolean>;
}
