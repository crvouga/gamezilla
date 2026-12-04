import type { HarnessCheckpointRoomDump } from '@pkgs/harness-console-shared-ts/checkpoint';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import { parseRoomLiveCheckpoint } from '@pkgs/room-root-shared-ts/live-checkpoint';
import type { CommandDedupOutcome } from '@pkgs/room-root-shared-ts/server-core-storage';
import {
  type LogEntry,
  ROOM_ERROR_TYPES,
  type RoomError,
} from '@pkgs/room-root-shared-ts/types';
import type { HarnessRoomNode } from './composition';

type RoomReplace = Parameters<HarnessRoomNode['replaceTopic']>[1];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRoomActor(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['clientId'] === 'string'
  );
}

function isLogEntry(value: unknown): value is LogEntry {
  return (
    isRecord(value) &&
    typeof value['seq'] === 'number' &&
    isMessageEnvelope(value['event']) &&
    (value['actor'] === undefined || isRoomActor(value['actor'])) &&
    (value['ts'] === undefined || typeof value['ts'] === 'number')
  );
}

function isRoomError(value: unknown): value is RoomError {
  return (
    isRecord(value) &&
    [...ROOM_ERROR_TYPES].some((type) => type === value['type']) &&
    (value['reason'] === undefined || typeof value['reason'] === 'string') &&
    (value['code'] === undefined || typeof value['code'] === 'string')
  );
}

function isDedupOutcome(value: unknown): value is CommandDedupOutcome {
  if (!isRecord(value)) return false;
  if (value['kind'] === 'committed') {
    const entries = value['entries'];
    return Array.isArray(entries) && entries.every(isLogEntry);
  }
  if (value['kind'] === 'rejected') return isRoomError(value['error']);
  return false;
}

function liveCheckpointOf(value: unknown): RoomReplace['liveCheckpoint'] {
  if (value === null) return null;
  const parsed = parseRoomLiveCheckpoint(value);
  if (parsed === null)
    throw new Error('checkpoint room has an invalid live checkpoint');
  return parsed;
}

function entriesOf(values: readonly unknown[]): LogEntry[] {
  return values.map((value) => {
    if (!isLogEntry(value))
      throw new Error('checkpoint room has an invalid log entry');
    return value;
  });
}

function dedupOf(
  dump: Readonly<Record<string, unknown>>
): RoomReplace['dedup'] {
  const dedup: Record<string, CommandDedupOutcome> = {};
  for (const [key, value] of Object.entries(dump)) {
    if (!isDedupOutcome(value))
      throw new Error(`checkpoint room dedup outcome ${key} is invalid`);
    dedup[key] = value;
  }
  return dedup;
}

export function roomReplaceFromDump(
  room: HarnessCheckpointRoomDump
): RoomReplace {
  return {
    liveCheckpoint: liveCheckpointOf(room.liveCheckpoint),
    entries: entriesOf(room.entries),
    dedup: dedupOf(room.dedup),
  };
}
