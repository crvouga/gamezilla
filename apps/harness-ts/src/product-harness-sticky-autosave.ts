import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { ProductHarnessSession } from '@pkgs/harness-console-shared-ts/ports';
import type { BestEffortFailures } from './product-harness-best-effort';
import type { SnapshotSessionCtx } from './product-harness-snapshots';
import { saveProductHarnessStickySnapshot } from './product-harness-snapshots';

const AUTOSAVE_DEBOUNCE_MS = 1500;

export type StickyAutosaveArgs = {
  readonly session: ProductHarnessSession;
  readonly timers: Timers;
  readonly snapshotCtx: () => SnapshotSessionCtx;
  readonly disposed: () => boolean;
  readonly recordFailure: BestEffortFailures;
};

type AutosaveLifecycle = { stopped: boolean };

function createStickySaver(
  args: StickyAutosaveArgs,
  lifecycle: AutosaveLifecycle
): () => Promise<void> {
  const { session, snapshotCtx, disposed, recordFailure } = args;
  let inFlight: Promise<void> | null = null;

  const saveOnce = (): Promise<void> =>
    saveProductHarnessStickySnapshot(snapshotCtx())
      .then(async () => {
        if (disposed() || lifecycle.stopped) return;
        await session
          .refreshSnapshotPaletteCommands()
          .catch((error: unknown) => {
            recordFailure('palette refresh after sticky autosave', error);
          });
      })
      .catch((error: unknown) => {
        recordFailure('sticky snapshot autosave', error);
      })
      .finally(() => {
        inFlight = null;
      });

  return () => {
    if (disposed() || lifecycle.stopped || session.snapshotRestoring) {
      return Promise.resolve();
    }
    if (inFlight !== null) return inFlight;
    inFlight = saveOnce();
    return inFlight;
  };
}

function listenForPageHide(
  flush: () => void,
  onVisibility: () => void
): () => void {
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('pagehide', flush);
    globalThis.document?.addEventListener('visibilitychange', onVisibility);
  }
  return () => {
    if (typeof globalThis.removeEventListener !== 'function') return;
    globalThis.removeEventListener('pagehide', flush);
    globalThis.document?.removeEventListener('visibilitychange', onVisibility);
  };
}

export function installProductHarnessStickyAutosave(
  args: StickyAutosaveArgs
): () => void {
  const { session, timers, disposed } = args;
  const lifecycle: AutosaveLifecycle = { stopped: false };
  const runSave = createStickySaver(args, lifecycle);
  let timer: ReturnType<Timers['setTimeout']> | null = null;

  const clearTimer = (): void => {
    if (timer === null) return;
    timers.clearTimeout(timer);
    timer = null;
  };

  const schedule = (): void => {
    if (disposed() || lifecycle.stopped || session.snapshotRestoring) return;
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
  const unlistenPageHide = listenForPageHide(flush, onVisibility);

  schedule();

  return () => {
    lifecycle.stopped = true;
    clearTimer();
    unsubWake();
    unlistenPageHide();
  };
}
