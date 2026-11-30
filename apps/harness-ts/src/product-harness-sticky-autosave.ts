import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { ProductHarnessSession } from '@pkgs/harness-console-shared-ts/ports';
import type { SnapshotSessionCtx } from './product-harness-snapshots';
import { saveProductHarnessStickySnapshot } from './product-harness-snapshots';

const AUTOSAVE_DEBOUNCE_MS = 1500;

export type StickyAutosaveArgs = {
  readonly session: ProductHarnessSession;
  readonly timers: Timers;
  readonly snapshotCtx: () => SnapshotSessionCtx;
  readonly disposed: () => boolean;
};

export function installProductHarnessStickyAutosave(
  args: StickyAutosaveArgs
): () => void {
  const { session, timers, snapshotCtx, disposed } = args;
  let timer: ReturnType<Timers['setTimeout']> | null = null;
  let inFlight: Promise<void> | null = null;
  let stopped = false;

  const clearTimer = (): void => {
    if (timer === null) return;
    timers.clearTimeout(timer);
    timer = null;
  };

  const runSave = (): Promise<void> => {
    if (disposed() || stopped || session.snapshotRestoring) {
      return Promise.resolve();
    }
    if (inFlight !== null) return inFlight;
    inFlight = saveProductHarnessStickySnapshot(snapshotCtx())
      .then(async () => {
        if (disposed() || stopped) return;
        await session.refreshSnapshotPaletteCommands().catch(() => {});
      })
      .catch(() => {})
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  const schedule = (): void => {
    if (disposed() || stopped || session.snapshotRestoring) return;
    clearTimer();
    timer = timers.setTimeout(() => {
      timer = null;
      void runSave();
    }, AUTOSAVE_DEBOUNCE_MS);
  };

  const flush = (): void => {
    clearTimer();
    void runSave();
  };

  const onVisibility = (): void => {
    if (globalThis.document?.visibilityState === 'hidden') flush();
  };

  const unsubWake = session.subscribeDomainWake(() => {
    schedule();
  });

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('pagehide', flush);
    globalThis.document?.addEventListener('visibilitychange', onVisibility);
  }

  schedule();

  return () => {
    stopped = true;
    clearTimer();
    unsubWake();
    if (typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('pagehide', flush);
      globalThis.document?.removeEventListener(
        'visibilitychange',
        onVisibility
      );
    }
  };
}
