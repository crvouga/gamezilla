import type { ScopeActivity } from './scope-activity';

export type Freshness = {
  readonly validatedAtMs: number;
  readonly ageMs: number;
  readonly sourceAsOfMs: number | null;
  readonly status: 'fresh' | 'stale';
};

export type SyncState =
  | { readonly kind: 'synced' }
  | { readonly kind: 'refreshing' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'retrying'; readonly retryAfterMs: number }
  | {
      readonly kind: 'failed';
      readonly reason: 'incompatible' | 'invalid' | 'error';
    };

export type QueryState<R> =
  | { readonly availability: 'reading' }
  | { readonly availability: 'not_downloaded'; readonly sync: SyncState }
  | { readonly availability: 'denied' }
  | {
      readonly availability: 'available';
      readonly value: R;
      readonly freshness: Freshness;
      readonly sync: SyncState;
      readonly pendingWrites: number;
    };

export type QueryWatch<R> = {
  readonly getSnapshot: () => QueryState<R>;
  readonly subscribe: (listener: () => void) => () => void;
};

export type StoredSnapshot = {
  readonly state: 'present' | 'denied';
  readonly validatedAtMs: number | null;
  readonly sourceAsOfMs: number | null;
};

export type StateInputs<R> = {
  readonly hydrated: boolean;
  readonly snapshot: StoredSnapshot | null;
  readonly value:
    | { readonly ok: true; readonly value: R }
    | { readonly ok: false };
  readonly activity: ScopeActivity;
  readonly online: boolean;
  readonly nowMs: number;
  readonly staleAfterMs: number;
  readonly pendingWrites: number;
};

export function deriveSyncState(
  activity: ScopeActivity,
  online: boolean
): SyncState {
  if (activity.failure !== null)
    return { kind: 'failed', reason: activity.failure };
  if (!online) return { kind: 'offline' };
  if (activity.refreshing) return { kind: 'refreshing' };
  if (activity.retryAfterMs !== null)
    return { kind: 'retrying', retryAfterMs: activity.retryAfterMs };
  return { kind: 'synced' };
}

export function deriveFreshness(
  snapshot: StoredSnapshot,
  nowMs: number,
  staleAfterMs: number
): Freshness {
  const validatedAtMs = snapshot.validatedAtMs ?? nowMs;
  const ageMs = Math.max(0, nowMs - validatedAtMs);
  return {
    validatedAtMs,
    ageMs,
    sourceAsOfMs: snapshot.sourceAsOfMs,
    status: ageMs > staleAfterMs ? 'stale' : 'fresh',
  };
}

export function deriveQueryState<R>(inputs: StateInputs<R>): QueryState<R> {
  if (!inputs.hydrated) return { availability: 'reading' };
  const sync = deriveSyncState(inputs.activity, inputs.online);
  const snapshot = inputs.snapshot;
  if (snapshot?.state === 'denied') return { availability: 'denied' };
  if (snapshot === null || !inputs.value.ok)
    return { availability: 'not_downloaded', sync };
  return {
    availability: 'available',
    value: inputs.value.value,
    freshness: deriveFreshness(snapshot, inputs.nowMs, inputs.staleAfterMs),
    sync,
    pendingWrites: inputs.pendingWrites,
  };
}
