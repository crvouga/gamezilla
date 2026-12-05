import { present } from '@pkgs/assert-root-shared-ts/present';
import type { ClientRoomStorage } from './core-storage';
import type { LogEntry } from './types';

export const COMMITTED_LOG_SEGMENT_SIZE = 128;

const MAX_ORPHAN_PROBE = 1024;

export type CommittedLogManifest = {
  readonly lastSeq: number;
  readonly segments: number;
};

export interface CommittedLogBlobs {
  readManifest(): Promise<CommittedLogManifest | null>;
  writeManifest(manifest: CommittedLogManifest): Promise<void>;
  removeManifest(): Promise<void>;
  readSegment(index: number): Promise<LogEntry[] | null>;
  writeSegment(index: number, entries: readonly LogEntry[]): Promise<void>;
  removeSegment(index: number): Promise<void>;
}

export type SegmentedCommittedLog = Pick<
  ClientRoomStorage,
  'loadCommitted' | 'appendCommitted' | 'resetCommitted'
>;

type Loaded = { lastSeq: number; entries: LogEntry[] };
type Segments = { entries: LogEntry[]; tail: LogEntry[] };
type LogState = { manifest: CommittedLogManifest | null; tail: LogEntry[] };

const EMPTY_MANIFEST: CommittedLogManifest = { lastSeq: 0, segments: 0 };

function isContiguous(entries: readonly LogEntry[]): boolean {
  for (let i = 1; i < entries.length; i++) {
    const previous = present(entries[i - 1], 'previous committed entry');
    const current = present(entries[i], 'committed entry');
    if (current.seq !== previous.seq + 1) return false;
  }
  return true;
}

async function removeSegments(
  blobs: CommittedLogBlobs,
  count: number
): Promise<void> {
  for (let i = 0; i < count; i++) await blobs.removeSegment(i);
  await blobs.removeManifest();
}

async function removeOrphans(blobs: CommittedLogBlobs): Promise<void> {
  for (let i = 0; i < MAX_ORPHAN_PROBE; i++) {
    if ((await blobs.readSegment(i)) === null) return;
    await blobs.removeSegment(i);
  }
}

async function readAllSegments(
  blobs: CommittedLogBlobs,
  manifest: CommittedLogManifest
): Promise<Segments | null> {
  const reads: Promise<LogEntry[] | null>[] = [];
  for (let i = 0; i < manifest.segments; i++) reads.push(blobs.readSegment(i));
  const segments = await Promise.all(reads);
  const entries: LogEntry[] = [];
  let tail: LogEntry[] = [];
  for (const segment of segments) {
    if (segment === null) return null;
    for (const e of segment) entries.push(e);
    tail = segment;
  }
  return isContiguous(entries) ? { entries, tail } : null;
}

async function resetLog(
  blobs: CommittedLogBlobs,
  state: LogState
): Promise<void> {
  const count = state.manifest?.segments ?? 0;
  state.manifest = EMPTY_MANIFEST;
  state.tail = [];
  await removeSegments(blobs, count);
}

async function loadLog(
  blobs: CommittedLogBlobs,
  state: LogState
): Promise<Loaded> {
  const stored = await blobs.readManifest();
  if (stored === null) {
    await removeOrphans(blobs);
    state.manifest = EMPTY_MANIFEST;
    state.tail = [];
    return { lastSeq: 0, entries: [] };
  }
  const read = await readAllSegments(blobs, stored);
  state.manifest = stored;
  if (read === null) {
    await resetLog(blobs, state);
    return { lastSeq: 0, entries: [] };
  }
  state.tail = read.tail;
  const last = read.entries[read.entries.length - 1];
  return {
    lastSeq: last === undefined ? stored.lastSeq : last.seq,
    entries: read.entries,
  };
}

async function appendLog(
  blobs: CommittedLogBlobs,
  state: LogState,
  segmentSize: number,
  entries: readonly LogEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  if (state.manifest === null) await loadLog(blobs, state);
  let segments = (state.manifest ?? EMPTY_MANIFEST).segments;
  let written = 0;
  for (
    let round = 0;
    round < entries.length && written < entries.length;
    round++
  ) {
    if (segments === 0 || state.tail.length >= segmentSize) {
      segments += 1;
      state.tail = [];
    }
    const take = Math.min(
      segmentSize - state.tail.length,
      entries.length - written
    );
    for (const entry of entries.slice(written, written + take))
      state.tail.push(entry);
    written += take;
    await blobs.writeSegment(segments - 1, state.tail);
  }
  const last = present(entries[entries.length - 1], 'appended entry');
  state.manifest = { lastSeq: last.seq, segments };
  await blobs.writeManifest(state.manifest);
}

export function createSegmentedCommittedLog(
  blobs: CommittedLogBlobs,
  segmentSize: number = COMMITTED_LOG_SEGMENT_SIZE
): SegmentedCommittedLog {
  if (!Number.isInteger(segmentSize) || segmentSize < 1)
    throw new RangeError(
      `segment size needs a positive integer, got ${segmentSize}`
    );
  const state: LogState = { manifest: null, tail: [] };
  return {
    loadCommitted: () => loadLog(blobs, state),
    appendCommitted: (entries) => appendLog(blobs, state, segmentSize, entries),
    resetCommitted: () => resetLog(blobs, state),
  };
}
