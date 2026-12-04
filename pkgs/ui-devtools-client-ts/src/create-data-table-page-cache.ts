import { createAsync } from '@pkgs/async-root-client-ts/solid';
import { pageCacheKey } from '@pkgs/ui-devtools-shared-ts/data-table-metrics';
import type {
  CacheMaps,
  PageView,
} from '@pkgs/ui-devtools-shared-ts/data-table-page-load';
import {
  createCacheMaps,
  ensurePageLoad,
  entryToView,
} from '@pkgs/ui-devtools-shared-ts/data-table-page-load';
import type {
  DataTableLoadPage,
  DataTableOrderDir,
  DataTablePageCacheEntry,
} from '@pkgs/ui-devtools-shared-ts/data-table-types';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';

export type DataTablePageCache<T> = {
  readonly view: Accessor<PageView<T>>;
  readonly pageIndex: Accessor<number>;
  readonly pageCount: Accessor<number>;
  readonly orderBy: Accessor<string | null>;
  readonly orderDir: Accessor<DataTableOrderDir>;
  readonly setPageIndex: (index: number) => void;
  readonly toggleSort: (columnId: string) => void;
  readonly retry: () => void;
};

type PageRequest = {
  readonly key: string;
  readonly offset: number;
  readonly pageSize: number;
  readonly orderBy: string | null;
  readonly orderDir: DataTableOrderDir;
};

function createTableNav(args: {
  readonly defaultOrderBy: Accessor<string | null>;
  readonly defaultOrderDir: Accessor<DataTableOrderDir>;
  readonly sourceKey: Accessor<string | number | undefined>;
  readonly onReset: () => void;
}) {
  const [pageIndex, setPageIndexState] = createSignal(0);
  const [orderBy, setOrderBy] = createSignal<string | null>(
    untrack(args.defaultOrderBy)
  );
  const [orderDir, setOrderDir] = createSignal<DataTableOrderDir>(
    untrack(args.defaultOrderDir)
  );
  const [epoch, setEpoch] = createSignal(0);
  const bumpEpoch = () => {
    args.onReset();
    setEpoch((e) => e + 1);
  };

  createEffect(
    () =>
      [
        args.sourceKey(),
        args.defaultOrderBy(),
        args.defaultOrderDir(),
      ] as const,
    ([, nextOrderBy, nextOrderDir]) => {
      setPageIndexState(0);
      setOrderBy(nextOrderBy);
      setOrderDir(nextOrderDir);
      bumpEpoch();
    },
    { defer: true }
  );

  const toggleSort = (columnId: string) => {
    setPageIndexState(0);
    if (untrack(orderBy) === columnId) {
      setOrderDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setOrderBy(columnId);
      setOrderDir('asc');
    }
    bumpEpoch();
  };

  return {
    pageIndex,
    orderBy,
    orderDir,
    epoch,
    setPageIndex: (index: number) => setPageIndexState(Math.max(0, index)),
    toggleSort,
    bumpEpoch,
  };
}

type PageLoader<T> = ReturnType<typeof createPageLoader<T>>;

function createPageLoader<T>(
  readMaps: () => CacheMaps<T>,
  loadPage: Accessor<DataTableLoadPage<T>>
) {
  return createAsync<DataTablePageCacheEntry<T>, [PageRequest]>({
    operation: (_ctx, req) =>
      ensurePageLoad({
        maps: readMaps(),
        key: req.key,
        loadPage: untrack(loadPage),
        offset: req.offset,
        pageSize: req.pageSize,
        orderBy: req.orderBy,
        orderDir: req.orderDir,
      }),
    options: { getKey: (req) => req.key },
  });
}

function createPageRequest(
  nav: ReturnType<typeof createTableNav>,
  pageSize: Accessor<number>
): Accessor<PageRequest> {
  return createMemo<PageRequest>(() => {
    const size = pageSize();
    const offset = nav.pageIndex() * size;
    const orderBy = nav.orderBy();
    const orderDir = nav.orderDir();
    return {
      key: pageCacheKey(orderBy, orderDir, offset, size),
      offset,
      pageSize: size,
      orderBy,
      orderDir,
    };
  });
}

function followPageRequests<T>(args: {
  readonly request: Accessor<PageRequest>;
  readonly epoch: Accessor<number>;
  readonly readMaps: () => CacheMaps<T>;
  readonly loader: PageLoader<T>;
  readonly setView: (view: PageView<T>) => void;
}): void {
  createEffect(
    () => [args.request(), args.epoch()] as const,
    ([staticRequest, staticEpoch]) => {
      const cached = args.readMaps().cache.get(staticRequest.key);
      if (cached != null) {
        args.setView(entryToView(cached));
        return;
      }
      args.setView({ status: 'loading' });
      const isCurrent = () =>
        untrack(args.request).key === staticRequest.key &&
        untrack(args.epoch) === staticEpoch;
      args.loader.run(staticRequest).then(
        (entry) => {
          if (isCurrent()) args.setView(entryToView(entry));
        },
        () => undefined
      );
    }
  );
}

function pageCountOf<T>(view: PageView<T>, pageSize: Accessor<number>): number {
  if (view.status !== 'ready') return 1;
  return Math.max(1, Math.ceil(view.totalCount / pageSize()) || 1);
}

export function createDataTablePageCache<T>(args: {
  readonly loadPage: Accessor<DataTableLoadPage<T>>;
  readonly sourceKey: Accessor<string | number | undefined>;
  readonly pageSize: Accessor<number>;
  readonly defaultOrderBy: Accessor<string | null>;
  readonly defaultOrderDir: Accessor<DataTableOrderDir>;
}): DataTablePageCache<T> {
  let maps: CacheMaps<T> = createCacheMaps<T>();
  const readMaps = () => maps;
  const nav = createTableNav({
    defaultOrderBy: args.defaultOrderBy,
    defaultOrderDir: args.defaultOrderDir,
    sourceKey: args.sourceKey,
    onReset: () => {
      maps = createCacheMaps<T>();
    },
  });
  const [view, setView] = createSignal<PageView<T>>({ status: 'loading' });
  const loader = createPageLoader<T>(readMaps, args.loadPage);
  const request = createPageRequest(nav, args.pageSize);
  followPageRequests({
    request,
    epoch: nav.epoch,
    readMaps,
    loader,
    setView,
  });

  const retry = () => {
    const key = untrack(request).key;
    maps.cache.delete(key);
    maps.inflight.delete(key);
    nav.bumpEpoch();
  };

  const pageCount = createMemo(() => pageCountOf(view(), args.pageSize));

  return {
    view,
    pageIndex: nav.pageIndex,
    pageCount,
    orderBy: nav.orderBy,
    orderDir: nav.orderDir,
    setPageIndex: nav.setPageIndex,
    toggleSort: nav.toggleSort,
    retry,
  };
}
