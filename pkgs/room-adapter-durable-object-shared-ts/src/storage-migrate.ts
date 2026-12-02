import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { assertKeywordRecord } from '@pkgs/keyword-shared-ts/keyword';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';
import type { RoomDoKeyNs } from './storage-keys';
import { DO_KV_MULTI_KEY_LIMIT, dedupKey, eventKey } from './storage-keys';
import type {
  DurableObjectKvStorage,
  DurableObjectKvTransaction,
} from './types';

type KeyNs = RoomDoKeyNs;

type LegacyPersisted = {
  events: LogEntry[];
  dedup: object;
};

export type RoomDoMeta = { lastSeq: number };

function emptyLegacy(): LegacyPersisted {
  return { events: [], dedup: {} };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLegacyLogEntry(value: unknown): value is LogEntry {
  return (
    isPlainRecord(value) &&
    typeof value['seq'] === 'number' &&
    isPlainRecord(value['event'])
  );
}

function parseLegacyEvent(value: unknown): LogEntry {
  if (!isLegacyLogEntry(value)) {
    throw new Error('room.do legacy blob holds a malformed event');
  }
  return value;
}

function readLegacyEvents(raw: Record<string, unknown>): LogEntry[] {
  const events = raw['events'];
  return Array.isArray(events) ? events.map(parseLegacyEvent) : [];
}

function parseDedup(raw: Record<string, unknown>): object {
  const dedup = raw['dedup'];
  return typeof dedup === 'object' && dedup !== null ? dedup : {};
}

function assertOptionalPersistedState(raw: Record<string, unknown>): void {
  const maybeState = raw['state'];
  if (isPlainRecord(maybeState)) {
    assertKeywordRecord(assert, maybeState, 'room.do persisted state');
  }
}

export function parseLegacyPersistedBlob(raw: unknown): LegacyPersisted {
  if (!isPlainRecord(raw)) return emptyLegacy();
  const events = readLegacyEvents(raw);
  assertOptionalPersistedState(raw);
  return { events, dedup: parseDedup(raw) };
}

function chunkKeys(keys: readonly string[], size: number): string[][] {
  return Array.from({ length: Math.ceil(keys.length / size) }, (_, n) =>
    keys.slice(n * size, (n + 1) * size)
  );
}

export async function putEntriesBatched(
  kv: DurableObjectKvTransaction,
  entries: Record<string, unknown>
): Promise<void> {
  for (const chunk of chunkKeys(Object.keys(entries), DO_KV_MULTI_KEY_LIMIT)) {
    const batch: Record<string, unknown> = {};
    for (const k of chunk) {
      batch[k] = entries[k];
    }
    await kv.put(batch);
  }
}

export async function migrateLegacyBlobToV3(
  kv: DurableObjectKvStorage,
  ns: KeyNs
): Promise<void> {
  const raw = await kv.get(ns.legacyBlob);
  if (raw === undefined) {
    await kv.put(ns.meta, { lastSeq: 0 } satisfies RoomDoMeta);
    return;
  }
  const legacy = parseLegacyPersistedBlob(raw);
  const entries: Record<string, unknown> = {};
  for (const e of legacy.events) {
    entries[eventKey(ns, e.seq)] = e;
  }
  for (const [commandId, outcome] of Object.entries(legacy.dedup)) {
    entries[dedupKey(ns, commandId)] = outcome;
  }
  const lastSeq =
    legacy.events.length > 0
      ? present(
          legacy.events[legacy.events.length - 1],
          'legacy.events[legacy.events.length - 1]'
        ).seq
      : 0;
  entries[ns.meta] = { lastSeq } satisfies RoomDoMeta;
  await kv.transaction(async (tx) => {
    await putEntriesBatched(tx, entries);
    await tx.delete(ns.legacyBlob);
  });
}
