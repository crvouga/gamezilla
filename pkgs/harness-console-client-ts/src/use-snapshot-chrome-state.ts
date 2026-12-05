import type { ProductHarnessSnapshotInfo } from '@pkgs/harness-console-shared-ts/ports';
import { createMemo, createSignal } from 'solid-js';
import type { useProductHarnessSnapshots } from './use-product-harness-snapshots';

export type SortKey = 'newest' | 'oldest';

type SnapshotListApi = ReturnType<typeof useProductHarnessSnapshots>;

function sortSnaps(
  snaps: readonly ProductHarnessSnapshotInfo[],
  sort: SortKey
): readonly ProductHarnessSnapshotInfo[] {
  const copy = [...snaps];
  copy.sort((a, b) =>
    sort === 'newest'
      ? b.createdAtMs - a.createdAtMs
      : a.createdAtMs - b.createdAtMs
  );
  return copy;
}

function snapByIdMap(
  snaps: readonly ProductHarnessSnapshotInfo[]
): ReadonlyMap<string, ProductHarnessSnapshotInfo> {
  const map = new Map<string, ProductHarnessSnapshotInfo>();
  for (const s of snaps) map.set(s.id, s);
  return map;
}

function useCheckedSnapshotIds(
  snaps: () => readonly ProductHarnessSnapshotInfo[]
) {
  const [checkedIds, setCheckedIds] = createSignal<ReadonlySet<string>>(
    (prev: ReadonlySet<string> | undefined) => {
      const next = new Set<string>();
      for (const s of snaps()) {
        if (prev?.has(s.id)) next.add(s.id);
      }
      return prev !== undefined && next.size === prev.size ? prev : next;
    }
  );

  const onToggleChecked = (id: string, next: boolean) => {
    setCheckedIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  };

  const clearChecked = () => setCheckedIds(new Set<string>());

  return {
    get checkedIds() {
      return checkedIds();
    },
    setCheckedIds,
    onToggleChecked,
    clearChecked,
  };
}

function useSelectedSnapshotId(
  snaps: () => readonly ProductHarnessSnapshotInfo[]
) {
  const [selectedId, setSelectedId] = createSignal<string | null>(
    (prev: string | null | undefined) => {
      const current = snaps();
      if (prev != null && current.some((s) => s.id === prev)) return prev;
      const firstCompatible = current.find((s) => s.compatible);
      return (firstCompatible ?? current[0])?.id ?? null;
    }
  );

  return {
    get selectedId() {
      return selectedId();
    },
    setSelectedId,
  };
}

function toggleAllHandler(
  checked: ReturnType<typeof useCheckedSnapshotIds>,
  sortedSnaps: () => readonly ProductHarnessSnapshotInfo[]
): (next: boolean) => void {
  return (next) => {
    if (!next) {
      checked.clearChecked();
      return;
    }
    checked.setCheckedIds(new Set(sortedSnaps().map((s) => s.id)));
  };
}

function useDeleteFlow(
  list: SnapshotListApi,
  checked: ReturnType<typeof useCheckedSnapshotIds>,
  selected: ReturnType<typeof useSelectedSnapshotId>
) {
  const [pendingDeleteIds, setPendingDeleteIds] = createSignal<
    readonly string[] | null
  >(null);
  const closeDelete = () => setPendingDeleteIds(null);
  const runDelete = async () => {
    const ids = pendingDeleteIds();
    if (ids === null || ids.length === 0) return;
    await list.onDeleteMany(ids);
    checked.clearChecked();
    selected.setSelectedId((prev) =>
      prev !== null && ids.includes(prev) ? null : prev
    );
    setPendingDeleteIds(null);
  };
  return { pendingDeleteIds, setPendingDeleteIds, closeDelete, runDelete };
}

function usePurgeFlow(list: SnapshotListApi) {
  const [purgeOpen, setPurgeOpen] = createSignal(false);
  const closePurge = () => setPurgeOpen(false);
  const runPurge = async () => {
    await list.onPurgeIncompatible();
    setPurgeOpen(false);
  };
  return { purgeOpen, setPurgeOpen, closePurge, runPurge };
}

export function useSnapshotChromeState(list: SnapshotListApi) {
  const [sort, setSort] = createSignal<SortKey>('newest');
  const snaps = () => list.snaps;
  const selected = useSelectedSnapshotId(snaps);
  const checked = useCheckedSnapshotIds(snaps);
  const deletion = useDeleteFlow(list, checked, selected);
  const purge = usePurgeFlow(list);

  const sortedSnaps = createMemo(() => sortSnaps(snaps(), sort()));
  const snapById = createMemo(() => snapByIdMap(snaps()));

  const onToggleAll = toggleAllHandler(checked, sortedSnaps);

  const selectedSnap = () => {
    const id = selected.selectedId;
    return id === null ? undefined : snapById().get(id);
  };

  return {
    get selectedId() {
      return selected.selectedId;
    },
    setSelectedId: selected.setSelectedId,
    get sort() {
      return sort();
    },
    setSort,
    get checkedIds() {
      return checked.checkedIds;
    },
    get pendingDeleteIds() {
      return deletion.pendingDeleteIds();
    },
    setPendingDeleteIds: deletion.setPendingDeleteIds,
    get purgeOpen() {
      return purge.purgeOpen();
    },
    setPurgeOpen: purge.setPurgeOpen,
    get sortedSnaps() {
      return sortedSnaps();
    },
    get snapById() {
      return snapById();
    },
    onToggleChecked: checked.onToggleChecked,
    onToggleAll,
    closeDelete: deletion.closeDelete,
    runDelete: deletion.runDelete,
    closePurge: purge.closePurge,
    runPurge: purge.runPurge,
    get hasCompatibleSelection() {
      const snap = selectedSnap();
      return snap !== undefined && snap.compatible;
    },
    get hasIncompatible() {
      return snaps().some((s) => !s.compatible);
    },
  };
}
