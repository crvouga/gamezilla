import type { PersonZone } from './person-time';
import { localIso, utcIso } from './person-time';
import type { SeenAt } from './person-types';
import type { TimeRange, TraceRef, TraceStore } from './types';

export const OUTWARD_MS = 7 * 24 * 60 * 60 * 1000;

export type Seen = { readonly last?: SeenAt; readonly next?: SeenAt };

type Outward = {
  readonly rerun: (atMs: number) => string;
  readonly instantMs: number;
  readonly nowMs: number;
  readonly range: TimeRange;
  readonly zone: PersonZone;
};

export async function lookOutward(
  store: TraceStore,
  userIds: readonly string[],
  scope: Outward
): Promise<Seen> {
  const before = {
    startMs: scope.range.startMs - OUTWARD_MS,
    endMs: scope.range.startMs - 1,
  };
  const after = {
    startMs: scope.range.endMs + 1,
    endMs: Math.min(scope.range.endMs + OUTWARD_MS, scope.nowMs),
  };
  let last: Found | undefined;
  let next: Found | undefined;
  for (const userId of userIds) {
    last = latestOf(
      last,
      await firstTrace(store, userId, before, 'newest'),
      userId
    );
    if (after.endMs <= after.startMs) continue;
    next = earliestOf(
      next,
      await firstTrace(store, userId, after, 'oldest'),
      userId
    );
  }
  return {
    ...(last === undefined ? {} : { last: seenAt(last, scope) }),
    ...(next === undefined ? {} : { next: seenAt(next, scope) }),
  };
}

type Found = { readonly ref: TraceRef; readonly userId: string };

async function firstTrace(
  store: TraceStore,
  userId: string,
  window: TimeRange,
  order: 'newest' | 'oldest'
): Promise<TraceRef | undefined> {
  return (await store.findByUser(userId, window, { limit: 1, order }))[0];
}

function latestOf(
  current: Found | undefined,
  candidate: TraceRef | undefined,
  userId: string
): Found | undefined {
  if (candidate === undefined) return current;
  if (
    !(current === undefined || candidate.startedAtMs > current.ref.startedAtMs)
  )
    return current;
  return { ref: candidate, userId };
}

function earliestOf(
  current: Found | undefined,
  candidate: TraceRef | undefined,
  userId: string
): Found | undefined {
  if (candidate === undefined) return current;
  if (
    !(current === undefined || candidate.startedAtMs < current.ref.startedAtMs)
  )
    return current;
  return { ref: candidate, userId };
}

function seenAt(found: Found, scope: Outward): SeenAt {
  const atMs = found.ref.startedAtMs;
  return {
    userId: found.userId,
    traceId: found.ref.traceId,
    atUtc: utcIso(atMs),
    atLocal: localIso(atMs, scope.zone),
    offsetMs: atMs - scope.instantMs,
    rerun: scope.rerun(atMs),
  };
}
