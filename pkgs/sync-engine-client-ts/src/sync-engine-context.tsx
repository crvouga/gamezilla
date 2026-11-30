/** @jsxImportSource @solidjs/web */

import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import {
  type Accessor,
  createContext,
  type ParentProps,
  untrack,
  useContext,
} from 'solid-js';

import type { SyncEngine } from './sync-engine-port';
import type { SyncEngineStatus } from './sync-status';

// `null` is "no provider", so the hook can name the provider to mount.
const EngineContext = createContext<SyncEngine | null>(null);

/**
 * Whether the mounted engine's identity matches this tab's selected account
 * (not a sticky prior-account engine during switch). Defaults to `true`.
 */
const PaintGateContext = createContext<Accessor<boolean>>(() => true);

export function SyncEngineProvider(props: ParentProps<{ value: SyncEngine }>) {
  // Stable engine handle: read once on mount by design (not tracked).
  const engine = untrack(() => props.value);
  return <EngineContext value={engine}>{props.children}</EngineContext>;
}

export function SyncEnginePaintGateProvider(
  props: ParentProps<{ ready: Accessor<boolean> }>
) {
  // The accessor itself is the reactive value; its identity is stable.
  const ready = untrack(() => props.ready);
  return <PaintGateContext value={ready}>{props.children}</PaintGateContext>;
}

/** Raw engine instance (stable; no status subscription). */
export function useSyncEngineInstance(): SyncEngine {
  const engine = useContext(EngineContext);
  if (engine === null) {
    throw new Error(
      'useSyncEngine: provider missing — mount inside SyncEngineProvider'
    );
  }
  return engine;
}

/**
 * Integration facade: engine methods plus reactive `status` / `paintReady`
 * accessors. Prefer this over reaching for engine internals.
 */
export type SyncEngineApi = Omit<SyncEngine, 'status'> & {
  /** Live sync status (tracked). */
  readonly status: Accessor<SyncEngineStatus>;
  /** Always-current status read for callbacks (untracked). */
  readonly getStatus: () => SyncEngineStatus;
  /** Whether UI may paint this identity's local data (tracked). */
  readonly paintReady: Accessor<boolean>;
};

export function useSyncEngine(): SyncEngineApi {
  const engine = useSyncEngineInstance();
  const status = createSubscriptionSignal(engine.status);
  const paintReady = useContext(PaintGateContext);
  return {
    db: engine.db,
    watch: engine.watch.bind(engine),
    connect: () => engine.connect(),
    disconnect: () => engine.disconnect(),
    clearLocalData: (options) => engine.clearLocalData(options),
    waitForFirstSync: () => engine.waitForFirstSync(),
    refreshQueries: () => engine.refreshQueries(),
    subscribeQuery: engine.subscribeQuery,
    subscribeQueries: engine.subscribeQueries,
    mutationOutcome: (mutationId) => engine.mutationOutcome(mutationId),
    mutationFeedback: (mutationName, scope) =>
      engine.mutationFeedback(mutationName, scope),
    listRejections: () => engine.listRejections(),
    unheardRefusals: () => engine.unheardRefusals(),
    pendingMutationCount: () => engine.pendingMutationCount(),
    wakeUploads: engine.wakeUploads,
    notifyLocalMutation: engine.notifyLocalMutation,
    registerMutationDrain: engine.registerMutationDrain,
    ensurePush: engine.ensurePush,
    status,
    getStatus: () => engine.status.getSnapshot(),
    paintReady,
  };
}
