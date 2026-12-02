import type { Timers } from '@pkgs/clock-shared-ts/types';
import type {
  OperationOutcome,
  OperationWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  AnyServerMutation,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { LocalVerdict } from './operation-outcome-state';
import { deriveOperationOutcome } from './operation-outcome-state';
import type { QueryWatch } from './query-state';

export type OperationSelection = {
  readonly mutationId?: string;
  readonly scope?: Readonly<Record<string, string>>;
};

export type OperationWatch<R> = {
  readonly getSnapshot: () => OperationOutcome<R> | null | undefined;
  readonly subscribe: (listener: () => void) => () => void;
};

export type HydratedSource<T> = {
  readonly getSnapshot: () => T;
  readonly getHydrated: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
};

export type OperationObserverDeps = {
  readonly settlement: (mutationId: string) => HydratedSource<LocalVerdict>;
  readonly latestMutationId: (
    mutationName: string,
    scope: Readonly<Record<string, string>> | undefined
  ) => HydratedSource<string | null>;
  readonly outcomeScope: (mutationId: string) => QueryWatch<OperationWire>;
  readonly now: () => number;
  readonly timers: Timers;
};

type Settlement = HydratedSource<LocalVerdict>;

type Binding = {
  readonly id: string | null;
  readonly settlement: Settlement | null;
  snapshot: QueryWatch<OperationWire> | null;
  readonly stop: () => void;
};

type WatchState = {
  readonly listeners: Set<() => void>;
  binding: Binding;
  feedback: HydratedSource<string | null> | null;
  stopSession: (() => void) | null;
  expiryHandle: unknown;
};

const UNBOUND: Binding = {
  id: null,
  settlement: null,
  snapshot: null,
  stop: () => undefined,
};

function localVerdict(binding: Binding): LocalVerdict | undefined {
  const { settlement } = binding;
  if (settlement === null || !settlement.getHydrated()) return undefined;
  return settlement.getSnapshot();
}

function emit(state: WatchState): void {
  for (const listener of [...state.listeners]) listener();
}

function bindOperation(
  deps: OperationObserverDeps,
  state: WatchState,
  id: string | null
): Binding {
  state.binding.stop();
  if (id === null) return UNBOUND;
  const notify = (): void => emit(state);
  const settlement = deps.settlement(id);
  let stopSnapshot = (): void => undefined;
  const binding: Binding = {
    id,
    settlement,
    snapshot: null,
    stop: () => {
      stopSettlement();
      stopSnapshot();
    },
  };
  const readServerOutcome = (): void => {
    if (binding.snapshot !== null) return;
    if (localVerdict(binding)?.status !== 'confirmed') return;
    binding.snapshot = deps.outcomeScope(id);
    stopSnapshot = binding.snapshot.subscribe(notify);
  };
  const stopSettlement = settlement.subscribe(() => {
    readServerOutcome();
    notify();
  });
  readServerOutcome();
  return binding;
}

function scheduleExpiry(
  deps: OperationObserverDeps,
  state: WatchState,
  outcome: OperationOutcome<unknown>
): void {
  if (state.expiryHandle !== null) deps.timers.clearTimeout(state.expiryHandle);
  state.expiryHandle = null;
  if (outcome.phase !== 'needs_action') return;
  state.expiryHandle = deps.timers.setTimeout(
    () => emit(state),
    Math.max(0, outcome.action.expiresAtMs - deps.now())
  );
}

function readOutcome(
  deps: OperationObserverDeps,
  state: WatchState,
  def: AnyServerMutation
): OperationOutcome<unknown> | null | undefined {
  const { binding } = state;
  if (binding.id === null)
    return state.feedback?.getHydrated() === false ? undefined : null;
  const local = localVerdict(binding);
  if (local === undefined) return undefined;
  const outcome = deriveOperationOutcome({
    local,
    snapshot: binding.snapshot?.getSnapshot() ?? null,
    result: def.result,
    nowMs: deps.now(),
  });
  scheduleExpiry(deps, state, outcome);
  return outcome;
}

function startSession(
  deps: OperationObserverDeps,
  state: WatchState,
  def: AnyServerMutation,
  selection: OperationSelection
): () => void {
  if (selection.mutationId !== undefined) {
    state.binding = bindOperation(deps, state, selection.mutationId);
    return () => state.binding.stop();
  }
  const feedback = deps.latestMutationId(def.name, selection.scope);
  state.feedback = feedback;
  const latest = (): string | null => feedback.getSnapshot();
  const stopFeedback = feedback.subscribe(() => {
    const next = latest();
    if (next !== state.binding.id)
      state.binding = bindOperation(deps, state, next);
    emit(state);
  });
  state.binding = bindOperation(
    deps,
    state,
    feedback.getHydrated() ? latest() : null
  );
  return () => {
    stopFeedback();
    state.binding.stop();
    state.feedback = null;
  };
}

function open<D extends AnyServerMutation>(
  deps: OperationObserverDeps,
  def: D,
  selection: OperationSelection
): OperationWatch<MutationResult<D>>;
function open(
  deps: OperationObserverDeps,
  def: AnyServerMutation,
  selection: OperationSelection
): OperationWatch<unknown> {
  const state: WatchState = {
    listeners: new Set(),
    binding: UNBOUND,
    feedback: null,
    stopSession: null,
    expiryHandle: null,
  };
  return {
    getSnapshot: () => readOutcome(deps, state, def),
    subscribe(listener) {
      state.listeners.add(listener);
      state.stopSession ??= startSession(deps, state, def, selection);
      return () => {
        state.listeners.delete(listener);
        if (state.listeners.size > 0) return;
        state.stopSession?.();
        state.stopSession = null;
        if (state.expiryHandle !== null)
          deps.timers.clearTimeout(state.expiryHandle);
        state.expiryHandle = null;
      };
    },
  };
}

export function createOperationObserver(deps: OperationObserverDeps) {
  return {
    open: <D extends AnyServerMutation>(
      def: D,
      selection: OperationSelection = {}
    ) => open(deps, def, selection),
  };
}
