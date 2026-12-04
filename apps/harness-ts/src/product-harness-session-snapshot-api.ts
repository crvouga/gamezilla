import type {
  ProductHarnessPaletteCommand,
  ProductHarnessSession,
} from '@pkgs/harness-console-shared-ts/ports';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { createProductHarnessChessCommands } from './product-harness-chess-seed';
import {
  buildProductHarnessPaletteCommands,
  buildSnapshotLoadCommands,
} from './product-harness-fault-commands';
import type { SnapshotSessionCtx } from './product-harness-snapshots';
import {
  deleteProductHarnessSnapshot,
  deleteProductHarnessSnapshots,
  listProductHarnessSnapshots,
  loadProductHarnessSnapshot,
  purgeIncompatibleProductHarnessSnapshotsFromStore,
  saveProductHarnessSnapshot,
} from './product-harness-snapshots';

export type SnapshotSessionApiArgs = {
  readonly snapshotStore: ObjectStore;
  readonly sessionRef: { current: ProductHarnessSession | null };
  readonly snapshotCtx: () => SnapshotSessionCtx;
  readonly getSnapshotLoads: () => ProductHarnessPaletteCommand[];
  readonly setSnapshotLoads: (cmds: ProductHarnessPaletteCommand[]) => void;
  readonly commands: ReturnType<typeof createProductHarnessChessCommands>;
  readonly notify: () => void;
  readonly fireDomainWake: (label: string) => void;
};

async function refreshSnapshotLoads(
  session: ProductHarnessSession,
  setSnapshotLoads: (cmds: ProductHarnessPaletteCommand[]) => void,
  notify: () => void
): Promise<void> {
  const cmds = await buildSnapshotLoadCommands(session);
  setSnapshotLoads(cmds);
  notify();
}

function paletteCommandsFor(
  session: ProductHarnessSession,
  commands: SnapshotSessionApiArgs['commands'],
  getSnapshotLoads: () => ProductHarnessPaletteCommand[],
  fireDomainWake: (label: string) => void
): ProductHarnessPaletteCommand[] {
  const seed: ProductHarnessPaletteCommand[] = commands.map((c) => ({
    id: `cmd:${c.id}`,
    title: c.label,
    category: 'Commands',
    keywords: [c.id, c.label],
    run: () => session.runCommand(c.id),
  }));
  return [
    ...buildProductHarnessPaletteCommands(session).map((cmd) =>
      wrapPaletteWake(cmd, fireDomainWake)
    ),
    ...getSnapshotLoads(),
    ...seed,
  ];
}

function snapshotWriteMethods(
  args: SnapshotSessionApiArgs,
  refreshLoads: () => Promise<void>
): Pick<
  ProductHarnessSession,
  | 'saveSnapshot'
  | 'deleteSnapshot'
  | 'deleteSnapshots'
  | 'purgeIncompatibleSnapshots'
> {
  const { snapshotStore, snapshotCtx } = args;
  return {
    async saveSnapshot(label) {
      const info = await saveProductHarnessSnapshot(snapshotCtx(), label);
      await refreshLoads();
      return info;
    },
    async deleteSnapshot(id) {
      await deleteProductHarnessSnapshot(snapshotStore, id);
      await refreshLoads();
    },
    async deleteSnapshots(ids) {
      await deleteProductHarnessSnapshots(snapshotStore, ids);
      await refreshLoads();
    },
    async purgeIncompatibleSnapshots() {
      const n =
        await purgeIncompatibleProductHarnessSnapshotsFromStore(snapshotStore);
      await refreshLoads();
      return n;
    },
  };
}

export function snapshotSessionMethods(
  args: SnapshotSessionApiArgs
): Pick<
  ProductHarnessSession,
  | 'listPaletteCommands'
  | 'refreshSnapshotPaletteCommands'
  | 'listSnapshots'
  | 'saveSnapshot'
  | 'loadSnapshot'
  | 'deleteSnapshot'
  | 'deleteSnapshots'
  | 'purgeIncompatibleSnapshots'
> {
  const {
    snapshotStore,
    sessionRef,
    snapshotCtx,
    getSnapshotLoads,
    setSnapshotLoads,
    commands,
    notify,
    fireDomainWake,
  } = args;
  const live = (): ProductHarnessSession => {
    const s = sessionRef.current;
    if (s === null) throw new Error('harness session not ready');
    return s;
  };
  const refreshLoads = async (): Promise<void> => {
    await refreshSnapshotLoads(live(), setSnapshotLoads, notify);
  };
  return {
    listPaletteCommands() {
      return paletteCommandsFor(
        live(),
        commands,
        getSnapshotLoads,
        fireDomainWake
      );
    },
    refreshSnapshotPaletteCommands: refreshLoads,
    listSnapshots: () => listProductHarnessSnapshots(snapshotStore),
    loadSnapshot: (id) => loadProductHarnessSnapshot(snapshotCtx(), id),
    ...snapshotWriteMethods(args, refreshLoads),
  };
}

function wrapPaletteWake(
  cmd: ProductHarnessPaletteCommand,
  fireDomainWake: (label: string) => void
): ProductHarnessPaletteCommand {
  return {
    ...cmd,
    run: async () => {
      await cmd.run();
      fireDomainWake('fault');
    },
  };
}
