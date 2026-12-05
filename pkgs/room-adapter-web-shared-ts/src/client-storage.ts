import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import {
  isMessageEnvelope,
  isPlainRecord,
  type Message,
} from '@pkgs/message-shared-ts/message';
import type {
  ClientRoomStorage,
  QueuedCommand,
} from '@pkgs/room-root-shared-ts/core-storage';
import {
  parseRoomLiveCheckpoint,
  type RoomLiveCheckpoint,
  roomLiveCheckpoint,
} from '@pkgs/room-root-shared-ts/live-checkpoint';
import type {
  CommittedLogBlobs,
  CommittedLogManifest,
  SegmentedCommittedLog,
} from '@pkgs/room-root-shared-ts/segmented-committed-log';
import { createSegmentedCommittedLog } from '@pkgs/room-root-shared-ts/segmented-committed-log';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

const crash: Assert = Assert.crash();

type WebStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readJson(raw: string | null): unknown {
  if (raw === null || raw.length === 0) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function parseManifest(raw: unknown): CommittedLogManifest | null {
  if (!isPlainRecord(raw)) return null;
  const lastSeq = raw['lastSeq'];
  const segments = raw['segments'];
  if (!isNonNegativeInt(lastSeq) || !isNonNegativeInt(segments)) return null;
  return { lastSeq, segments };
}

function isStoredLogEntry(item: unknown): item is LogEntry {
  return (
    isPlainRecord(item) &&
    typeof item['seq'] === 'number' &&
    isMessageEnvelope(item['event'])
  );
}

function parseEntries(raw: unknown): LogEntry[] | null {
  if (!Array.isArray(raw) || !raw.every(isStoredLogEntry)) return null;
  return raw;
}

function isQueuedCommand(item: unknown): item is QueuedCommand {
  return (
    isPlainRecord(item) &&
    typeof item['id'] === 'string' &&
    typeof item['ts'] === 'number' &&
    isMessageEnvelope(item['payload'])
  );
}

function webCommittedLogBlobs(
  storage: WebStorage,
  prefix: string
): CommittedLogBlobs {
  const manifestKey = `${prefix}:committed`;
  const segmentKey = (i: number): string => `${prefix}:committed.${String(i)}`;
  return {
    readManifest: async () => {
      const parsed = parseManifest(readJson(storage.getItem(manifestKey)));
      if (parsed === null) storage.removeItem(manifestKey);
      return parsed;
    },
    writeManifest: async (manifest) => {
      storage.setItem(manifestKey, JSON.stringify(manifest));
    },
    removeManifest: async () => {
      storage.removeItem(manifestKey);
    },
    readSegment: async (i) =>
      parseEntries(readJson(storage.getItem(segmentKey(i)))),
    writeSegment: async (i, entries) => {
      storage.setItem(segmentKey(i), JSON.stringify(entries));
    },
    removeSegment: async (i) => {
      storage.removeItem(segmentKey(i));
    },
  };
}

export class WebClientStorage implements ClientRoomStorage {
  private readonly log: SegmentedCommittedLog;
  private readonly queueKey: string;

  constructor(
    private readonly prefix: string,
    private readonly storage: WebStorage
  ) {
    crash.nonEmptyString(prefix, 'WebClientStorage prefix must be non-empty');
    this.log = createSegmentedCommittedLog(
      webCommittedLogBlobs(storage, prefix)
    );
    this.queueKey = `${prefix}:queue`;
  }

  loadCommitted(): Promise<{ lastSeq: number; entries: LogEntry[] }> {
    return this.log.loadCommitted();
  }

  appendCommitted(entries: readonly LogEntry[]): Promise<void> {
    return this.log.appendCommitted(entries);
  }

  async resetCommitted(): Promise<void> {
    await this.log.resetCommitted();
    this.storage.removeItem(`${this.prefix}:live-checkpoint`);
  }

  async loadQueued(): Promise<QueuedCommand[]> {
    const parsed = readJson(this.storage.getItem(this.queueKey));
    return Array.isArray(parsed) && parsed.every(isQueuedCommand) ? parsed : [];
  }

  async saveQueued(queue: readonly QueuedCommand[]): Promise<void> {
    this.storage.setItem(this.queueKey, JSON.stringify(queue));
  }

  async loadLiveCheckpoint(): Promise<RoomLiveCheckpoint | null> {
    return parseRoomLiveCheckpoint(
      readJson(this.storage.getItem(`${this.prefix}:live-checkpoint`))
    );
  }

  async replaceLiveCheckpoint(
    expectedSeq: number,
    payload: Message | null
  ): Promise<boolean> {
    const checkpoint =
      payload === null ? null : roomLiveCheckpoint(expectedSeq, payload);
    const manifest = parseManifest(
      readJson(this.storage.getItem(`${this.prefix}:committed`))
    );
    if ((manifest?.lastSeq ?? 0) !== expectedSeq) return false;
    const key = `${this.prefix}:live-checkpoint`;
    if (checkpoint === null) this.storage.removeItem(key);
    else this.storage.setItem(key, JSON.stringify(checkpoint));
    return true;
  }
}
