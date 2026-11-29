/**
 * `useSlowLoading` -- whether a run has lasted long enough to show that it
 * is working. Most local-first writes answer within
 * {@link LOADING_FACE_DELAY_MS}; showing a spinner for them only flashes, so
 * a mutation surface keeps its resting face until this turns true.
 */

import { useTimers } from '@pkgs/clock-client-ts/solid';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { MutationPhase } from './mutation-lifecycle';

/** How long a run may take before its surface shows a loading state. */
export const LOADING_FACE_DELAY_MS = 400;

export function useSlowLoading(
  phase: Accessor<MutationPhase>
): Accessor<boolean> {
  const timers = useTimers();
  const [waited, setWaited] = createSignal(false);
  createEffect(
    () => phase() === 'loading',
    (loading) => {
      if (!loading) return undefined;
      setWaited(false);
      const id = timers.setTimeout(
        () => setWaited(true),
        LOADING_FACE_DELAY_MS
      );
      return () => timers.clearTimeout(id);
    }
  );
  return () => phase() === 'loading' && waited();
}
