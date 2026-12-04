import type { TimeRange } from './types';

export const PAGE_SIZE = 50;
export const MAX_QUERY_MS = 72 * 60 * 60 * 1000;
const MIN_SPLIT_MS = 2_000;
const MAX_RANGE_VISITS = 4_096;

export type SearchHit = {
  readonly startedAtMs: number;
  readonly traceId: string;
};

export type FetchPage = (range: TimeRange) => Promise<readonly SearchHit[]>;

export type PagedHits = {
  readonly hits: readonly SearchHit[];
  readonly truncated?: 'limit' | 'range';
};

type Walk = {
  capped: boolean;
  narrow: boolean;
  readonly fetchPage: FetchPage;
  readonly found: Map<string, SearchHit>;
  readonly limit: number;
  readonly order: 'newest' | 'oldest';
};

export async function pageRange(
  fetchPage: FetchPage,
  range: TimeRange,
  options: { readonly limit: number; readonly order: 'newest' | 'oldest' }
): Promise<PagedHits> {
  const walk: Walk = {
    capped: false,
    narrow: false,
    fetchPage,
    found: new Map(),
    limit: options.limit,
    order: options.order,
  };
  await visit(walk, range);
  const ordered = [...walk.found.values()].sort(
    (a, b) =>
      (options.order === 'newest'
        ? b.startedAtMs - a.startedAtMs
        : a.startedAtMs - b.startedAtMs) ||
      (a.traceId < b.traceId ? -1 : a.traceId > b.traceId ? 1 : 0)
  );
  const hits = ordered.slice(0, options.limit);
  const cut = walk.capped || ordered.length > hits.length;
  if (cut) return { hits, truncated: 'limit' };
  return walk.narrow ? { hits, truncated: 'range' } : { hits };
}

async function visit(walk: Walk, range: TimeRange): Promise<void> {
  const pending: TimeRange[] = [range];
  for (let visits = 0; visits < MAX_RANGE_VISITS; visits++) {
    const next = pending.pop();
    if (next === undefined) return;
    await visitOne(walk, next, pending);
  }
  if (pending.length > 0) walk.narrow = true;
}

async function visitOne(
  walk: Walk,
  range: TimeRange,
  pending: TimeRange[]
): Promise<void> {
  if (walk.found.size >= walk.limit) {
    walk.capped = true;
    return;
  }
  const width = range.endMs - range.startMs;
  if (width <= MAX_QUERY_MS) {
    const page = await walk.fetchPage(range);
    if (page.length < PAGE_SIZE || width <= MIN_SPLIT_MS) {
      if (page.length >= PAGE_SIZE) walk.narrow = true;
      for (const hit of page) walk.found.set(hit.traceId, hit);
      return;
    }
  }
  const middle = Math.floor((range.startMs + range.endMs) / 2);
  const newer = { startMs: middle, endMs: range.endMs };
  const older = { startMs: range.startMs, endMs: middle };
  const [first, second] =
    walk.order === 'newest' ? [newer, older] : [older, newer];
  pending.push(second, first);
}
