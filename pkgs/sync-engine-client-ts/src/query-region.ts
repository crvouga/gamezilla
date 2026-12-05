import type {
  QueryState,
  SyncState,
} from '@pkgs/sync-engine-snapshots-client-ts/query-state';

export type SavedResultsNotice = {
  readonly kind: 'offline' | 'failed';
  readonly validatedAt: string;
};

export type QueryRegion<T> =
  | { readonly kind: 'reading' }
  | {
      readonly kind: 'not_downloaded';
      readonly sync: 'downloading' | 'offline' | 'failed';
    }
  | { readonly kind: 'denied' }
  | {
      readonly kind: 'ready';
      readonly values: T;
      readonly notice: SavedResultsNotice | null;
    };

export type RegionDraws<T, Drawn> = {
  readonly reading: () => Drawn;
  readonly notDownloaded: (
    sync: Extract<QueryRegion<T>, { kind: 'not_downloaded' }>['sync']
  ) => Drawn;
  readonly denied: () => Drawn;
  readonly ready: (state: Extract<QueryRegion<T>, { kind: 'ready' }>) => Drawn;
};

export function drawRegion<T, Drawn>(
  region: QueryRegion<T>,
  draws: RegionDraws<T, Drawn>
): Drawn {
  if (region.kind === 'reading') return draws.reading();
  if (region.kind === 'not_downloaded') return draws.notDownloaded(region.sync);
  if (region.kind === 'denied') return draws.denied();
  return draws.ready(region);
}

type Reads = readonly QueryState<unknown>[];

function downloadingState(
  sync: SyncState
): 'downloading' | 'offline' | 'failed' {
  if (sync.kind === 'offline') return 'offline';
  if (sync.kind === 'failed') return 'failed';
  return 'downloading';
}

function noticeFor(
  reads: readonly Extract<QueryState<unknown>, { availability: 'available' }>[]
): SavedResultsNotice | null {
  const failed = reads.some((read) => read.sync.kind === 'failed');
  const offline = reads.some((read) => read.sync.kind === 'offline');
  if (!failed && !offline) return null;
  const oldest = Math.min(...reads.map((read) => read.freshness.validatedAtMs));
  return {
    kind: failed ? 'failed' : 'offline',
    validatedAt: new Date(oldest).toISOString(),
  };
}

type Available<V> = Extract<QueryState<V>, { availability: 'available' }>;

function availableValue<V>(read: QueryState<V>): Available<V> {
  if (read.availability !== 'available')
    throw new Error(
      `query region expected an available read, got ${read.availability}`
    );
  return read;
}

function pendingRegion(reads: Reads): QueryRegion<never> | null {
  if (reads.some((read) => read.availability === 'reading'))
    return { kind: 'reading' };
  if (reads.some((read) => read.availability === 'denied'))
    return { kind: 'denied' };
  const missing = reads.find((read) => read.availability === 'not_downloaded');
  if (missing?.availability === 'not_downloaded')
    return { kind: 'not_downloaded', sync: downloadingState(missing.sync) };
  return null;
}

export function queryRegion<A, T>(
  read: QueryState<A>,
  project: (value: A) => T
): QueryRegion<T> {
  const pending = pendingRegion([read]);
  if (pending !== null) return pending;
  const available = availableValue(read);
  return {
    kind: 'ready',
    values: project(available.value),
    notice: noticeFor([available]),
  };
}

export function queryRegionPair<A, B, T>(
  first: QueryState<A>,
  second: QueryState<B>,
  project: (first: A, second: B) => T
): QueryRegion<T> {
  const pending = pendingRegion([first, second]);
  if (pending !== null) return pending;
  const a = availableValue(first);
  const b = availableValue(second);
  return {
    kind: 'ready',
    values: project(a.value, b.value),
    notice: noticeFor([a, b]),
  };
}
