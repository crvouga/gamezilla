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

const EngineContext = createContext<SyncEngine | null>(null);

const PaintGateContext = createContext<Accessor<boolean>>(() => true);

export function SyncEngineProvider(props: ParentProps<{ value: SyncEngine }>) {
  const engine = untrack(() => props.value);
  return <EngineContext value={engine}>{props.children}</EngineContext>;
}

export function SyncEnginePaintGateProvider(
  props: ParentProps<{ ready: Accessor<boolean> }>
) {
  const ready = untrack(() => props.ready);
  return <PaintGateContext value={ready}>{props.children}</PaintGateContext>;
}

export function useSyncEngineInstance(): SyncEngine {
  const engine = useContext(EngineContext);
  if (engine === null) {
    throw new Error(
      'useSyncEngine: provider missing — mount inside SyncEngineProvider'
    );
  }
  return engine;
}

export type SyncEngineApi = Omit<SyncEngine, 'status'> & {
  readonly status: Accessor<SyncEngineStatus>;
  readonly getStatus: () => SyncEngineStatus;
  readonly paintReady: Accessor<boolean>;
};

export function useSyncEngine(): SyncEngineApi {
  const engine = useSyncEngineInstance();
  const status = createSubscriptionSignal(engine.status);
  const paintReady = useContext(PaintGateContext);
  return {
    db: engine.db,
    watch: engine.watch.bind(engine),
    openQuery: (def, params) => engine.openQuery(def, params),
    connect: () => engine.connect(),
    disconnect: () => engine.disconnect(),
    clearLocalData: (options) => engine.clearLocalData(options),
    waitForFirstSync: () => engine.waitForFirstSync(),
    refreshQueries: () => engine.refreshQueries(),
    subscribeQuery: engine.subscribeQuery,
    subscribeQueries: engine.subscribeQueries,
    openOperation: (def, selection) => engine.openOperation(def, selection),
    mutationOutcome: (mutationId) => engine.mutationOutcome(mutationId),
    mutationFeedback: (mutationName, scope) =>
      engine.mutationFeedback(mutationName, scope),
    listRejections: () => engine.listRejections(),
    unheardRefusals: () => engine.unheardRefusals(),
    pendingMutationCount: () => engine.pendingMutationCount(),
    blobs: engine.blobs,
    cancelUnacceptedMutation: (mutationId) =>
      engine.cancelUnacceptedMutation(mutationId),
    wakeUploads: engine.wakeUploads,
    notifyLocalMutation: engine.notifyLocalMutation,
    registerMutationDrain: engine.registerMutationDrain,
    ensurePush: engine.ensurePush,
    status,
    getStatus: () => engine.status.getSnapshot(),
    paintReady,
  };
}
