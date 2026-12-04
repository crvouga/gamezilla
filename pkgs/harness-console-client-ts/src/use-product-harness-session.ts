import type {
  BootProductHarnessOptions,
  ProductHarnessSession,
} from '@pkgs/harness-console-shared-ts/ports';
import { type Accessor, createEffect, createSignal } from 'solid-js';

export type ProductHarnessSessionState =
  | { readonly status: 'idle' }
  | { readonly status: 'booting' }
  | { readonly status: 'ready'; readonly session: ProductHarnessSession }
  | { readonly status: 'error'; readonly error: string };

export type UseProductHarnessSessionResult = {
  readonly state: ProductHarnessSessionState;
  readonly wipe: () => Promise<void>;
  readonly reboot: () => void;
};

type BootOutcome =
  | { readonly ok: true; readonly session: ProductHarnessSession }
  | { readonly ok: false; readonly error: string }
  | null;

type Boot = (
  opts?: BootProductHarnessOptions
) => Promise<ProductHarnessSession>;

type SetSessionState = (next: ProductHarnessSessionState) => void;

async function bootSession(args: {
  readonly boot: Boot;
  readonly skip: boolean;
  readonly isCancelled: () => boolean;
}): Promise<BootOutcome> {
  if (args.isCancelled()) return null;
  try {
    const session = await args.boot(
      args.skip ? { skipSnapshotLoad: true } : undefined
    );
    return { ok: true, session };
  } catch (err) {
    if (args.isCancelled()) return null;
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function reportCleanupFailure(what: string, err: unknown): void {
  console.warn(`[useProductHarnessSession] ${what} failed`, err);
}

async function disposeSession(session: ProductHarnessSession): Promise<void> {
  await session.dispose().catch((err: unknown) => {
    reportCleanupFailure('disposing a superseded session', err);
  });
}

function createSessionLifecycle(boot: Boot, setState: SetSessionState) {
  let current: ProductHarnessSession | null = null;
  let disposeGate: Promise<void> = Promise.resolve();
  let skipSnapshotLoad = false;

  function start(): () => void {
    let cancelled = false;
    let live: ProductHarnessSession | null = null;
    setState({ status: 'booting' });
    const skip = skipSnapshotLoad;
    skipSnapshotLoad = false;
    const isCancelled = () => cancelled;
    const run = disposeGate.then(async () => {
      const outcome = await bootSession({ boot, skip, isCancelled });
      if (outcome === null) return;
      if (!outcome.ok) {
        setState({ status: 'error', error: outcome.error });
        return;
      }
      if (isCancelled()) {
        await disposeSession(outcome.session);
        return;
      }
      live = outcome.session;
      current = outcome.session;
      setState({ status: 'ready', session: outcome.session });
    });
    return () => {
      cancelled = true;
      current = null;
      disposeGate = run
        .then(async () => {
          if (live !== null) await live.dispose();
        })
        .catch((err: unknown) => {
          reportCleanupFailure('disposing the session', err);
        });
    };
  }

  async function wipe(): Promise<void> {
    skipSnapshotLoad = true;
    const live = current;
    current = null;
    setState({ status: 'booting' });
    if (live === null) return;
    disposeGate = disposeGate
      .then(() => live.wipe())
      .catch((err: unknown) => {
        reportCleanupFailure('wiping the session', err);
      });
    await disposeGate;
  }

  return { start, wipe };
}

export function useProductHarnessSession(
  bootProductHarness: Boot,
  active: Accessor<boolean>
): UseProductHarnessSessionResult {
  const [state, setState] = createSignal<ProductHarnessSessionState>({
    status: 'idle',
  });
  const [generation, setGeneration] = createSignal(0);
  const lifecycle = createSessionLifecycle(bootProductHarness, setState);
  createEffect(
    () => ({ generation: generation(), active: active() }),
    (wanted) => {
      if (!wanted.active) {
        setState({ status: 'idle' });
        return;
      }
      return lifecycle.start();
    }
  );
  return {
    get state() {
      return state();
    },
    wipe: lifecycle.wipe,
    reboot() {
      setGeneration((n) => n + 1);
    },
  };
}
