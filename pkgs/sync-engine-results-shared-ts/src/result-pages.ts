import {
  canonicalJson,
  sha256Hex,
} from '@pkgs/sync-engine-shared-ts/canonical';

export type PageSnapshot<T> =
  | {
      readonly kind: 'page';
      readonly snapshot: string;
      readonly items: readonly T[];
      readonly next: string | null;
    }
  | { readonly kind: 'restart'; readonly snapshot: string };

export type PagedFeed<T> = {
  readonly snapshot: string;
  readonly items: readonly T[];
  readonly next: string | null;
};

type Cursor = { readonly snapshot: string; readonly offset: number };

export function snapshotTokenOf(items: readonly unknown[]): string {
  return sha256Hex(`hqpg1\0${canonicalJson(items)}`).slice(0, 24);
}

export function encodeCursor(cursor: Cursor): string {
  return `${cursor.snapshot}.${String(cursor.offset)}`;
}

export function decodeCursor(cursor: string): Cursor | null {
  const split = cursor.lastIndexOf('.');
  if (split <= 0) return null;
  const offset = Number(cursor.slice(split + 1));
  if (!Number.isSafeInteger(offset) || offset < 0) return null;
  return { snapshot: cursor.slice(0, split), offset };
}

export function pageOf<T>(args: {
  readonly items: readonly T[];
  readonly snapshot: string;
  readonly cursor: string | null;
  readonly size: number;
}): PageSnapshot<T> {
  const decoded = args.cursor === null ? null : decodeCursor(args.cursor);
  if (args.cursor !== null && decoded === null)
    return { kind: 'restart', snapshot: args.snapshot };
  if (decoded !== null && decoded.snapshot !== args.snapshot)
    return { kind: 'restart', snapshot: args.snapshot };
  const offset = decoded?.offset ?? 0;
  const end = offset + args.size;
  return {
    kind: 'page',
    snapshot: args.snapshot,
    items: args.items.slice(offset, end),
    next:
      end < args.items.length
        ? encodeCursor({ snapshot: args.snapshot, offset: end })
        : null,
  };
}

export function appendPage<T>(
  feed: PagedFeed<T> | null,
  page: PageSnapshot<T>
): PagedFeed<T> | null {
  if (page.kind === 'restart') return null;
  if (feed === null) {
    return { snapshot: page.snapshot, items: page.items, next: page.next };
  }
  if (feed.snapshot !== page.snapshot) return null;
  return {
    snapshot: feed.snapshot,
    items: [...feed.items, ...page.items],
    next: page.next,
  };
}
