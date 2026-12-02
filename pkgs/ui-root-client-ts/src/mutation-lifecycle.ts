import { useTimers } from '@pkgs/clock-client-ts/solid';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import { type Accessor, createEffect, onCleanup, untrack } from 'solid-js';
import { MutationObservation } from './mutation-observation';
import { usePendingOperation } from './pending-navigation';
import type { UiCue } from './theme-context/index';
import { useUiCue } from './theme-context/index';

export type MutationPhase = 'idle' | 'loading' | 'success' | 'error';

export type MutationStateTransition = {
  readonly from: MutationPhase;
  readonly to: MutationPhase;
};

export type UseMutationLifecycleParams = {
  operation: (allowDeparture: () => void) => Promise<void>;
  onError?: ((error: Error) => void) | undefined;
  onPhaseChange?: ((transition: MutationStateTransition) => void) | undefined;
  /** The sound cue a finished operation plays; `success` when omitted. */
  successCue?: UiCue | undefined;
  /** The sound cue a failed operation plays; `error` when omitted. */
  errorCue?: UiCue | undefined;
};

export type UseMutationLifecycleResult = {
  phase: Accessor<MutationPhase>;
  error: Accessor<Error | null>;
  run: () => Promise<void>;
  reset: () => void;
};

export function useMutationLifecycle(
  params: UseMutationLifecycleParams
): UseMutationLifecycleResult {
  let guardsDeparture = true;
  const observation = new MutationObservation({
    operation: () => {
      guardsDeparture = true;
      return params.operation(() => {
        guardsDeparture = false;
      });
    },
    timers: useTimers(),
    onError: (error) => params.onError?.(error),
  });
  onCleanup(observation.dispose);
  const state = createSubscriptionSignal(observation);
  const cue = useUiCue();
  const phase = (): MutationPhase => state().phase;
  const error = (): Error | null => state().error;
  usePendingOperation(
    () => phase() === 'loading' && guardsDeparture,
    observation.reset
  );
  createEffect(
    () => ({ to: phase(), notify: params.onPhaseChange }),
    (next, previous) => {
      if (previous === undefined || previous.to === next.to) return;
      untrack(() => {
        if (next.to === 'success') cue(params.successCue ?? 'success');
        if (next.to === 'error') cue(params.errorCue ?? 'error');
        next.notify?.({ from: previous.to, to: next.to });
      });
    }
  );
  return { phase, error, run: observation.run, reset: observation.reset };
}
