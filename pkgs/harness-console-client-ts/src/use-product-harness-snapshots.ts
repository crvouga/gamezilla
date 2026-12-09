import type {
  ProductHarnessSession,
  ProductHarnessSnapshotInfo,
} from '@pkgs/harness-console-shared-ts/ports';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { createEffect, createSignal } from 'solid-js';

export function useProductHarnessSnapshots(
  session: () => ProductHarnessSession
) {
  const [snaps, setSnaps] = createSignal<readonly ProductHarnessSnapshotInfo[]>(
    []
  );
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const load = async (current: ProductHarnessSession) => {
    try {
      const list = await current.listSnapshots();
      setSnaps(list);
      await current.refreshSnapshotPaletteCommands();
      setError(null);
      return list;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return [];
    }
  };

  const refresh = () => load(session());

  createEffect(session, (current) => {
    void load(current);
  });

  const run: SnapshotRunner = async (op) => {
    setBusy(true);
    try {
      const result = await op();
      await refresh();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const dropLocal = (ids: readonly string[]) => {
    const drop = new Set(ids);
    setSnaps((prev) => prev.filter((s) => !drop.has(s.id)));
  };

  return {
    get snaps() {
      return snaps();
    },
    get busy() {
      return busy();
    },
    get error() {
      return error();
    },
    refresh,
    ...snapshotCommands({ session, snaps, run, dropLocal }),
  };
}

type SnapshotRunner = <T>(op: () => Promise<T>) => Promise<T>;

function snapshotCommands(args: {
  readonly session: () => ProductHarnessSession;
  readonly snaps: () => readonly ProductHarnessSnapshotInfo[];
  readonly run: SnapshotRunner;
  readonly dropLocal: (ids: readonly string[]) => void;
}) {
  const { session, snaps, run, dropLocal } = args;
  return {
    onSave: () => run(() => session().saveSnapshot()),
    onLoad: (id: string) => run(() => session().loadSnapshot(id)),
    onDelete: (id: string) =>
      run(async () => {
        dropLocal([id]);
        await session().deleteSnapshot(id);
      }),
    onDeleteMany: (ids: readonly string[]) =>
      run(async () => {
        dropLocal(ids);
        await session().deleteSnapshots(ids);
      }),
    onPurgeIncompatible: () =>
      run(async () => {
        const outdated = snaps()
          .filter((s) => !s.compatible)
          .map((s) => s.id);
        dropLocal(outdated);
        return session().purgeIncompatibleSnapshots();
      }),
  };
}

type SnapshotList = ReturnType<typeof useProductHarnessSnapshots>;

export function useSaveSnapshot(
  list: SnapshotList,
  onSaved: (id: string) => void
): () => void {
  const save = useMutationButton({
    operation: async () => {
      const info = await list.onSave();
      onSaved(info.id);
    },
    labels: {
      idle: 'Save snapshot',
      success: 'Snapshot saved',
      error: "Couldn't save the snapshot",
    },
  });
  return () => void save.run();
}

export function useLoadSnapshot(list: SnapshotList): (id: string) => void {
  let wanted = '';
  const load = useMutationButton({
    operation: async () => {
      await list.onLoad(wanted);
    },
    labels: { idle: 'Load snapshot', error: "Couldn't load the snapshot" },
  });
  return (id) => {
    wanted = id;
    void load.run();
  };
}
